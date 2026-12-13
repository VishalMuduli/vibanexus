import hashlib
import hmac
import json
from typing import Any, Dict, Optional
from uuid import uuid4

import razorpay
from fastapi import APIRouter, Header, HTTPException, Request, status
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.security import get_current_user
from app.models.subscription import PaymentMethod, PaymentOrderRequest, PaymentVerifyRequest, PlanCode
from app.services.subscription_service import subscription_service

router = APIRouter(tags=["Razorpay Checkout"])


class RazorpayCreateOrderRequest(BaseModel):
    amount: int
    currency: str = "INR"
    receipt: Optional[str] = None
    plan_code: Optional[PlanCode] = None
    payment_method: PaymentMethod = PaymentMethod.UPI


class RazorpayVerifyPaymentRequest(BaseModel):
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None
    internal_order_id: Optional[str] = None


def _get_razorpay_client() -> tuple[razorpay.Client, str]:
    settings = get_settings()
    key_id = (settings.RAZORPAY_KEY_ID or "").strip()
    key_secret = (settings.RAZORPAY_KEY_SECRET or "").strip()
    if not key_id or not key_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Razorpay credentials are not configured on the server.",
        )
    return razorpay.Client(auth=(key_id, key_secret)), key_secret


async def _resolve_optional_uid(authorization: Optional[str]) -> Optional[str]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    try:
        user = await get_current_user(authorization=authorization)
        return user.get("uid")
    except Exception:
        return None


@router.post("/create-order")
async def create_razorpay_order(
    payload: RazorpayCreateOrderRequest,
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    if payload.amount < 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Minimum order amount is 100 paise (INR 1.00).",
        )

    client, _ = _get_razorpay_client()
    receipt = payload.receipt or f"viba_rcpt_{uuid4().hex[:10]}"
    internal_order_id: Optional[str] = None

    uid = await _resolve_optional_uid(authorization)
    effective_amount = payload.amount
    if payload.plan_code and uid:
        internal_order = subscription_service.create_payment_order(
            uid,
            PaymentOrderRequest(plan_code=payload.plan_code, payment_method=payload.payment_method),
        )
        internal_order_id = internal_order["order_id"]
        effective_amount = int(internal_order["amount_inr"]) * 100

    order_payload: Dict[str, Any] = {
        "amount": effective_amount,
        "currency": payload.currency.upper(),
        "receipt": receipt,
    }
    if payload.plan_code:
        order_payload["notes"] = {"plan_code": payload.plan_code.value}

    try:
        rzp_order = client.order.create(data=order_payload)
    except razorpay.errors.BadRequestError as exc:
        msg = str(exc)
        if "auth" in msg.lower() or "key" in msg.lower():
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Razorpay authentication failed: {msg}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Razorpay order creation failed: {msg}")
    except razorpay.errors.ServerError as exc:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Razorpay server error: {exc}")
    except Exception as exc:
        msg = str(exc)
        if "401" in msg or "authentication" in msg.lower() or "unauthorized" in msg.lower():
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Razorpay authentication failed: {msg}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Razorpay order creation failed: {msg}")

    resp: Dict[str, Any] = {
        "order_id": rzp_order["id"],
        "amount": rzp_order["amount"],
        "currency": rzp_order["currency"],
        "receipt": rzp_order.get("receipt", receipt),
        "key_id": (get_settings().RAZORPAY_KEY_ID or "").strip(),
    }
    if internal_order_id:
        subscription_service.attach_razorpay_order_id(internal_order_id, rzp_order["id"])
        resp["internal_order_id"] = internal_order_id
    return resp


@router.post("/verify-payment")
async def verify_razorpay_payment(
    payload: RazorpayVerifyPaymentRequest,
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    order_id = (payload.razorpay_order_id or "").strip()
    payment_id = (payload.razorpay_payment_id or "").strip()
    signature = (payload.razorpay_signature or "").strip()

    if not order_id or not payment_id or not signature:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing required fields: razorpay_order_id, razorpay_payment_id, and razorpay_signature.",
        )

    _, key_secret = _get_razorpay_client()
    message = f"{order_id}|{payment_id}".encode("utf-8")
    generated_signature = hmac.new(key_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()

    if not hmac.compare_digest(generated_signature, signature):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment signature. Payment was not verified.",
        )

    result: Dict[str, Any] = {
        "verified": True,
        "status": "verified",
        "razorpay_order_id": order_id,
        "razorpay_payment_id": payment_id,
    }

    uid_verify = await _resolve_optional_uid(authorization)
    if payload.internal_order_id and uid_verify:
        activated = subscription_service.verify_payment_and_activate(
            uid_verify,
            PaymentVerifyRequest(
                order_id=payload.internal_order_id,
                transaction_id=payment_id,
                payment_status="paid",
            ),
        )
        result["payment"] = activated["payment"]
        result["subscription"] = activated["subscription"]

    return result


@router.post("/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(default=None, alias="X-Razorpay-Signature"),
    x_razorpay_event_id: Optional[str] = Header(default=None, alias="X-Razorpay-Event-Id"),
) -> Dict[str, Any]:
    """Verify Razorpay webhook HMAC-SHA256 signature and process payment/refund events idempotently."""
    settings = get_settings()
    webhook_secret = (settings.RAZORPAY_WEBHOOK_SECRET or "").strip()
    if not webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Razorpay webhook secret is not configured on the server.",
        )

    raw_body = await request.body()
    if not x_razorpay_signature:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing X-Razorpay-Signature header.",
        )

    expected_sig = hmac.new(webhook_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, x_razorpay_signature.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Razorpay webhook signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JSON webhook payload.")

    event_type = str(payload.get("event", ""))
    event_id = (x_razorpay_event_id or "").strip()
    if not event_id:
        # Fallback deterministic idempotency key from event + entity ID
        pay_id = payload.get("payload", {}).get("payment", {}).get("entity", {}).get("id", "")
        ord_id = payload.get("payload", {}).get("order", {}).get("entity", {}).get("id", "")
        if event_type and (pay_id or ord_id):
            event_id = f"{event_type}:{pay_id or ord_id}"

    return subscription_service.handle_razorpay_webhook(event_id, event_type, payload)
