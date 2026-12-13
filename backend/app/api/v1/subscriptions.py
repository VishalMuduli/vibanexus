import asyncio
import csv
import io
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from fastapi.responses import StreamingResponse

from app.core.security import get_current_user, require_admin, require_super_admin
from app.models.subscription import (
    AccountActionRequest,
    AdminCustomerUpdateRequest,
    KycProfileRecord,
    KycReviewRequest,
    KycSubmissionRequest,
    PaymentOrderRequest,
    PaymentVerifyRequest,
    PlanCode,
    RefundRequest,
    SubscriptionPlanConfig,
    UserDashboardSummary,
    UserSubscriptionRecord,
)
from app.services.subscription_service import subscription_service

public_router = APIRouter(tags=["Subscriptions & KYC"])
admin_router = APIRouter(
    prefix="/admin",
    tags=["Admin KYC & Subscriptions"],
    dependencies=[Depends(require_admin)],
)


# ------------------------------------------------------------------
# Public / Authenticated User Endpoints
# ------------------------------------------------------------------
@public_router.get("/subscriptions/plans", response_model=List[SubscriptionPlanConfig])
def list_subscription_plans() -> List[SubscriptionPlanConfig]:
    return subscription_service.list_plans()


@public_router.get("/subscriptions/dashboard", response_model=UserDashboardSummary)
def get_user_dashboard(user: Dict[str, Any] = Depends(get_current_user)) -> UserDashboardSummary:
    summary = subscription_service.get_user_dashboard(user["uid"])
    summary.kyc_profile = subscription_service.sanitize_kyc_for_customer(summary.kyc_profile)
    return summary


@public_router.post("/subscriptions/free-trial", response_model=UserSubscriptionRecord, status_code=status.HTTP_201_CREATED)
def activate_free_trial(user: Dict[str, Any] = Depends(get_current_user)) -> UserSubscriptionRecord:
    return subscription_service.activate_free_trial(user["uid"])


@public_router.post("/subscriptions/orders")
def create_payment_order(
    payload: PaymentOrderRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.create_payment_order(user["uid"], payload)


@public_router.post("/subscriptions/verify-payment")
def verify_payment(
    payload: PaymentVerifyRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.verify_payment_and_activate(user["uid"], payload)


@public_router.post("/kyc/send-otp")
def send_mobile_otp(
    mobile_number: str = Query(..., min_length=10),
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.send_mobile_otp(user["uid"], mobile_number)


@public_router.post("/kyc/verify-otp")
def verify_mobile_otp(
    otp: str = Query(..., min_length=4),
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.verify_mobile_otp(user["uid"], otp)


@public_router.post("/kyc/send-email-otp")
def send_email_otp(
    email: str = Query(..., min_length=5),
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.send_email_otp(user["uid"], email)


@public_router.post("/kyc/verify-email-otp")
def verify_email_otp(
    otp: str = Query(..., min_length=4),
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    return subscription_service.verify_email_otp(user["uid"], otp)


@public_router.get("/subscriptions/payments/{transaction_id}/receipt")
def get_payment_receipt(
    transaction_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    is_admin = user.get("role") in ("admin", "super_admin")
    return subscription_service.get_payment_receipt(user["uid"], transaction_id, is_admin=is_admin)


@public_router.get("/kyc/me", response_model=Optional[KycProfileRecord])
def get_my_kyc(user: Dict[str, Any] = Depends(get_current_user)) -> Optional[KycProfileRecord]:
    return subscription_service.sanitize_kyc_for_customer(subscription_service.get_kyc(user["uid"]))


@public_router.post("/kyc/submit", response_model=KycProfileRecord, status_code=status.HTTP_201_CREATED)
def submit_kyc(
    payload: KycSubmissionRequest,
    user: Dict[str, Any] = Depends(get_current_user),
) -> KycProfileRecord:
    rec = subscription_service.submit_kyc(
        user["uid"], payload, email_verified=bool(user.get("email_verified", True))
    )
    return subscription_service.sanitize_kyc_for_customer(rec) or rec


@public_router.post("/kyc/upload/{doc_type}", response_model=KycProfileRecord)
async def upload_kyc_document(
    doc_type: str,
    file: UploadFile = File(...),
    pdf_password: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
) -> KycProfileRecord:
    rec = await subscription_service.upload_kyc_document(user["uid"], doc_type, file, pdf_password=pdf_password)
    return subscription_service.sanitize_kyc_for_customer(rec) or rec


@public_router.post("/kyc/evaluate", response_model=KycProfileRecord)
def evaluate_my_kyc(user: Dict[str, Any] = Depends(get_current_user)) -> KycProfileRecord:
    rec = subscription_service.evaluate_kyc_documents(user["uid"], actor_uid=user["uid"])
    return subscription_service.sanitize_kyc_for_customer(rec) or rec


@public_router.get("/kyc/download-permission")
def get_my_download_permission(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    if user.get("admin") or user.get("super_admin") or user.get("role") in ("admin", "super_admin"):
        return {
            "download_allowed": True,
            "kyc_status": "approved",
            "account_status": "active",
            "subscription_active": True,
            "subscription_expired": False,
            "plan_code": "admin_unlimited",
            "daily_limit": 999999,
            "downloads_used_today": 0,
            "remaining_today": 999999,
            "reasons": [],
        }
    return subscription_service.check_download_permission(user["uid"])


# ------------------------------------------------------------------
# Admin KYC & Subscription Management Endpoints
# ------------------------------------------------------------------
@admin_router.get("/kyc", response_model=List[KycProfileRecord])
def admin_list_kyc(status_filter: Optional[str] = Query(default=None, alias="status")) -> List[KycProfileRecord]:
    return subscription_service.list_kyc_requests(status_filter=status_filter)


@admin_router.get("/kyc-notifications")
def admin_list_kyc_notifications(
    status_filter: str = Query(default="pending", alias="status"),
) -> Dict[str, Any]:
    items = subscription_service.list_admin_kyc_notifications(status_filter=status_filter)
    return {
        "pending_count": len(items) if status_filter == "pending" else len(subscription_service.list_admin_kyc_notifications("pending")),
        "notifications": items,
    }


@admin_router.get("/kyc-notifications/stream")
async def admin_stream_kyc_notifications() -> StreamingResponse:
    """Real-time SSE stream of pending KYC verification notifications."""
    async def event_generator():
        last_version = -1
        ticks = 0
        while ticks < 150:  # ~5 minutes per SSE connection; browser EventSource auto-reconnects
            current_version = subscription_service.get_kyc_notif_version()
            if current_version != last_version or ticks % 15 == 0:
                last_version = current_version
                items = subscription_service.list_admin_kyc_notifications("pending")
                payload = json.dumps({"pending_count": len(items), "notifications": items})
                yield f"data: {payload}\n\n"
            await asyncio.sleep(2)
            ticks += 1

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@admin_router.get("/kyc/{user_id}/documents")
def admin_get_kyc_documents(user_id: str) -> List[Dict[str, Any]]:
    return subscription_service.get_kyc_documents_admin(user_id)


@admin_router.get("/kyc/{user_id}/documents/{doc_type}/file")
def admin_download_kyc_document(
    user_id: str,
    doc_type: str,
    download: bool = Query(default=False),
    version_id: Optional[str] = Query(default=None),
    actor: Dict[str, Any] = Depends(require_admin),
):
    raw, content_type, filename = subscription_service.get_kyc_document_bytes_admin(
        user_id, doc_type, admin_uid=actor["uid"], version_id=version_id
    )
    disposition = "attachment" if download else "inline"
    return Response(
        content=raw,
        media_type=content_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@admin_router.get("/kyc/{user_id}/profile")
def admin_get_customer_full_profile(user_id: str) -> Dict[str, Any]:
    return subscription_service.admin_get_customer_full_profile(user_id)


@admin_router.post("/kyc/{user_id}/review", response_model=KycProfileRecord)
def admin_review_kyc(
    user_id: str,
    payload: KycReviewRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> KycProfileRecord:
    return subscription_service.review_kyc(user_id, payload, actor["uid"])


@admin_router.post("/kyc/{user_id}/verify-document/{doc_group}", response_model=KycProfileRecord)
def admin_verify_kyc_document_group(
    user_id: str,
    doc_group: str,
    payload: KycReviewRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> KycProfileRecord:
    return subscription_service.verify_kyc_document_group(
        user_id=user_id,
        doc_group=doc_group,
        decision=payload.decision,
        remarks=payload.remarks,
        admin_uid=actor["uid"],
    )


@admin_router.post("/kyc/{user_id}/re-evaluate", response_model=KycProfileRecord)
def admin_re_evaluate_kyc(
    user_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
) -> KycProfileRecord:
    return subscription_service.evaluate_kyc_documents(user_id, actor_uid=actor["uid"])


@admin_router.get("/kyc/{user_id}/history")
def admin_kyc_history(user_id: str) -> List[Dict[str, Any]]:
    return subscription_service.admin_get_kyc_history(user_id)


@admin_router.get("/verification-logs")
def admin_verification_logs() -> List[Dict[str, Any]]:
    return subscription_service.admin_list_verification_logs()


@admin_router.get("/duplicate-alerts")
def admin_duplicate_alerts() -> List[Dict[str, Any]]:
    return subscription_service.admin_list_duplicate_alerts()


@admin_router.post("/customers/{user_id}/suspend")
def admin_suspend_customer(
    user_id: str,
    payload: AccountActionRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return subscription_service.suspend_customer_account(user_id, payload.reason, actor["uid"])


@admin_router.post("/customers/{user_id}/reactivate")
def admin_reactivate_customer(
    user_id: str,
    payload: AccountActionRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return subscription_service.reactivate_customer_account(user_id, payload.reason, actor["uid"])


@admin_router.patch("/customers/{user_id}")
def admin_update_customer(
    user_id: str,
    payload: AdminCustomerUpdateRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return subscription_service.admin_update_customer(
        user_id,
        full_name=payload.full_name,
        email=payload.email,
        mobile_number=payload.mobile_number,
        organization=payload.organization,
        designation=payload.designation,
        reason=payload.reason or "Administrative profile update",
        admin_uid=actor["uid"],
    )


@admin_router.post("/payments/{transaction_id}/refund")
def admin_refund_payment(
    transaction_id: str,
    payload: RefundRequest,
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    from app.core.config import get_settings
    import razorpay as rzp_sdk

    settings = get_settings()
    rzp_client = None
    if (settings.RAZORPAY_KEY_ID or "").strip() and (settings.RAZORPAY_KEY_SECRET or "").strip():
        rzp_client = rzp_sdk.Client(auth=(settings.RAZORPAY_KEY_ID.strip(), settings.RAZORPAY_KEY_SECRET.strip()))
    return subscription_service.admin_issue_refund(
        transaction_id=transaction_id,
        reason=payload.reason,
        admin_uid=actor["uid"],
        amount_inr=payload.amount_inr,
        razorpay_client=rzp_client,
    )


@admin_router.get("/subscriptions")
def admin_list_subscriptions(q: Optional[str] = None) -> List[Dict[str, Any]]:
    return subscription_service.admin_list_subscriptions(q=q)


@admin_router.get("/customers")
def admin_list_customers(q: Optional[str] = None) -> List[Dict[str, Any]]:
    return subscription_service.admin_list_customers(q=q)


@admin_router.get("/payments")
def admin_list_payments(q: Optional[str] = None) -> List[Dict[str, Any]]:
    return subscription_service.admin_list_payments(q=q)


@admin_router.get("/users/{user_id}/downloads")
def admin_user_download_history(user_id: str) -> List[Dict[str, Any]]:
    return subscription_service.get_user_download_history(user_id)


@admin_router.get("/subscriptions/export-excel")
def admin_export_subscriptions_excel():
    xlsx_bytes = subscription_service.export_subscriptions_xlsx()
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=vibanexus_subscriptions_report.xlsx"},
    )


@admin_router.post("/subscriptions/{user_id}/manage", response_model=UserSubscriptionRecord)
def admin_manage_user_subscription(
    user_id: str,
    action: str = Query(..., description="activate | extend | change_plan | suspend | reactivate | cancel"),
    plan_code: PlanCode = Query(default=PlanCode.BASIC),
    reason: str = Query(default="Administrative adjustment"),
    extend_days: int = Query(default=30, ge=1, le=3650),
    actor: Dict[str, Any] = Depends(require_admin),
) -> UserSubscriptionRecord:
    return subscription_service.admin_manual_activate_or_suspend(
        user_id, action, plan_code, actor["uid"], reason, extend_days=extend_days
    )


@admin_router.put("/subscriptions/plans/{plan_code}", response_model=SubscriptionPlanConfig)
def admin_update_plan(
    plan_code: PlanCode,
    payload: SubscriptionPlanConfig,
    actor: Dict[str, Any] = Depends(require_super_admin),
) -> SubscriptionPlanConfig:
    return subscription_service.update_plan(plan_code, payload, actor["uid"])


@admin_router.get("/subscriptions/export")
def admin_export_subscriptions():
    rows = subscription_service.admin_list_subscriptions()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["subscription_id", "user_id", "full_name", "email", "mobile_number", "kyc_status", "plan_code", "status", "daily_download_limit", "downloads_used_today", "started_at", "expires_at"]
    )
    for r in rows:
        writer.writerow(
            [
                r.get("subscription_id"),
                r.get("user_id"),
                r.get("full_name"),
                r.get("email"),
                r.get("mobile_number"),
                r.get("kyc_status"),
                r.get("plan_code"),
                r.get("status"),
                r.get("daily_download_limit"),
                r.get("downloads_used_today"),
                r.get("started_at"),
                r.get("expires_at"),
            ]
        )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=vibanexus_subscriptions.csv"},
    )
