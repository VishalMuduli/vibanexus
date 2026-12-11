from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import threading
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.models.subscription import (
    KycProfileRecord,
    KycReviewRequest,
    KycStatus,
    KycSubmissionRequest,
    PaymentMethod,
    PaymentOrderRequest,
    PaymentTransactionRecord,
    PaymentVerifyRequest,
    PlanCode,
    SubscriptionPlanConfig,
    UserDashboardSummary,
    UserSubscriptionRecord,
)
from app.services.firebase_service import firebase_service

IST = timezone(timedelta(hours=5, minutes=30))

PLANS_COL = "subscription_plans"
KYC_COL = "user_kyc_profiles"
KYC_DOCS_COL = "kyc_documents"
OTP_COL = "mobile_otps"
SUBS_COL = "user_subscriptions"
ORDERS_COL = "payment_orders"
PAYMENTS_COL = "payment_transactions"
QUOTAS_COL = "daily_download_quotas"
NOTIFS_COL = "user_notifications"
AUDIT_COL = "role_audit_logs"

DEFAULT_PLANS: List[Dict[str, Any]] = [
    {
        "plan_code": PlanCode.FREE_TRIAL.value,
        "name": "Free Trial",
        "price_inr": 0,
        "validity_days": 14,
        "daily_download_limit": 1,
        "is_active": True,
        "description": "14-day introductory trial after Admin KYC approval (1 file/day).",
    },
    {
        "plan_code": PlanCode.BASIC.value,
        "name": "Basic",
        "price_inr": 349,
        "validity_days": 45,
        "daily_download_limit": 3,
        "is_active": True,
        "description": "45 days validity with up to 3 verified file downloads per day.",
    },
    {
        "plan_code": PlanCode.STANDARD.value,
        "name": "Standard",
        "price_inr": 699,
        "validity_days": 90,
        "daily_download_limit": 5,
        "is_active": True,
        "description": "3 months validity with up to 5 verified file downloads per day.",
    },
    {
        "plan_code": PlanCode.PREMIUM.value,
        "name": "Premium",
        "price_inr": 2499,
        "validity_days": 365,
        "daily_download_limit": 10,
        "is_active": True,
        "description": "1 year validity with up to 10 verified file downloads per day.",
    },
]

_QUOTA_LOCK = threading.Lock()
_ALLOWED_KYC_EXTS = {".jpg", ".jpeg", ".png", ".pdf"}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_utc().isoformat()


def _ist_date_str(now_utc: Optional[datetime] = None) -> str:
    dt = (now_utc or _now_utc()).astimezone(IST)
    return dt.strftime("%Y-%m-%d")


def _next_reset_ist_iso(now_utc: Optional[datetime] = None) -> str:
    dt = (now_utc or _now_utc()).astimezone(IST)
    next_midnight = (dt + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return next_midnight.isoformat()


def _identity_hash(value: str) -> str:
    secret = get_settings().API_SECRET_KEY.encode("utf-8")
    return hmac.new(secret, value.strip().upper().encode("utf-8"), hashlib.sha256).hexdigest()


def _mask_aadhaar(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    last4 = digits[-4:] if len(digits) >= 4 else "XXXX"
    return f"XXXX-XXXX-{last4}"


def _mask_pan(raw: str) -> str:
    clean = raw.strip().upper()
    if len(clean) == 10:
        return f"{clean[:2]}XXX{clean[5:9]}{clean[9]}"
    return "XXXXX0000X"


class SubscriptionService:
    # ------------------------------------------------------------------
    # Plan Configuration
    # ------------------------------------------------------------------
    def _ensure_plans(self) -> None:
        existing = firebase_service.list_documents(PLANS_COL)
        if not existing:
            for p in DEFAULT_PLANS:
                firebase_service.set_document(PLANS_COL, p["plan_code"], p)

    def list_plans(self) -> List[SubscriptionPlanConfig]:
        self._ensure_plans()
        docs = firebase_service.list_documents(PLANS_COL)
        order = {PlanCode.FREE_TRIAL.value: 0, PlanCode.BASIC.value: 1, PlanCode.STANDARD.value: 2, PlanCode.PREMIUM.value: 3}
        docs.sort(key=lambda d: order.get(str(d.get("plan_code")), 99))
        return [SubscriptionPlanConfig(**d) for d in docs]

    def get_plan(self, plan_code: PlanCode) -> SubscriptionPlanConfig:
        self._ensure_plans()
        doc = firebase_service.get_document(PLANS_COL, plan_code.value)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription plan not found.")
        return SubscriptionPlanConfig(**doc)

    def update_plan(self, plan_code: PlanCode, payload: SubscriptionPlanConfig, admin_uid: str) -> SubscriptionPlanConfig:
        self._ensure_plans()
        doc = payload.model_dump(mode="json")
        firebase_service.set_document(PLANS_COL, plan_code.value, doc)
        self._audit(admin_uid, "plan_config_updated", plan_code.value, f"Updated {plan_code.value} price={payload.price_inr}, limit={payload.daily_download_limit}")
        return SubscriptionPlanConfig(**doc)

    # ------------------------------------------------------------------
    # OTP & KYC Verification + Duplicate Account Prevention
    # ------------------------------------------------------------------
    def send_mobile_otp(self, user_id: str, mobile_number: str) -> Dict[str, Any]:
        digits = re.sub(r"\D", "", mobile_number)
        if len(digits) < 10:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid 10-digit mobile number required.")
        otp = "482910" if get_settings().environment == "development" else str(int(uuid4().int % 900000) + 100000)
        firebase_service.set_document(
            OTP_COL,
            user_id,
            {"user_id": user_id, "mobile_number": digits[-10:], "otp": otp, "verified": False, "created_at": _now_iso()},
        )
        return {"mobile_number": digits[-10:], "otp_sent": True, "dev_otp": otp if get_settings().environment == "development" else None}

    def verify_mobile_otp(self, user_id: str, otp: str) -> Dict[str, Any]:
        rec = firebase_service.get_document(OTP_COL, user_id)
        if not rec or rec.get("otp") != otp.strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mobile OTP.")
        rec["verified"] = True
        firebase_service.set_document(OTP_COL, user_id, rec)
        existing_kyc = firebase_service.get_document(KYC_COL, user_id)
        if existing_kyc:
            existing_kyc["mobile_verified"] = True
            firebase_service.set_document(KYC_COL, user_id, existing_kyc)
        return {"mobile_verified": True}

    def submit_kyc(self, user_id: str, payload: KycSubmissionRequest, email_verified: bool = True) -> KycProfileRecord:
        digits = re.sub(r"\D", "", payload.mobile_number)
        if len(digits) < 10:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mobile number.")
        norm_mobile = digits[-10:]

        aadhaar_digits = re.sub(r"\D", "", payload.aadhaar_or_vid)
        if len(aadhaar_digits) not in (12, 16) and len(payload.aadhaar_or_vid.strip()) < 8:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a valid 12-digit Aadhaar or 16-digit VID.")
        pan_clean = payload.pan_number.strip().upper()
        if not re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]$", pan_clean):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PAN format (expected e.g. ABCDE1234F).")

        existing_own = firebase_service.get_document(KYC_COL, user_id)
        if existing_own and existing_own.get("status") == KycStatus.APPROVED.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Verified identity details cannot be changed without Admin approval.",
            )

        aadhaar_fp = _identity_hash(aadhaar_digits or payload.aadhaar_or_vid)
        pan_fp = _identity_hash(pan_clean)

        # Strict One Person - One Account duplicate check across all other KYC records
        for other in firebase_service.list_documents(KYC_COL):
            if other.get("user_id") == user_id:
                continue
            if other.get("status") == KycStatus.REJECTED.value:
                continue
            if (
                other.get("aadhaar_fingerprint") == aadhaar_fp
                or other.get("pan_fingerprint") == pan_fp
                or other.get("mobile_number") == norm_mobile
                or other.get("email", "").lower() == payload.email.strip().lower()
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this verified identity (Aadhaar, PAN, mobile, or email) already exists. One person may maintain only one ViBa Nexus account.",
                )

        otp_rec = firebase_service.get_document(OTP_COL, user_id)
        mobile_ok = bool(otp_rec and otp_rec.get("verified") and otp_rec.get("mobile_number") == norm_mobile)

        now = _now_iso()
        kyc_id = existing_own.get("kyc_id") if existing_own else f"kyc_{uuid4().hex[:12]}"
        doc = {
            "kyc_id": kyc_id,
            "user_id": user_id,
            "full_name": payload.full_name.strip(),
            "mobile_number": norm_mobile,
            "mobile_verified": mobile_ok,
            "email": payload.email.strip().lower(),
            "email_verified": email_verified,
            "aadhaar_masked": _mask_aadhaar(payload.aadhaar_or_vid),
            "pan_masked": _mask_pan(pan_clean),
            "aadhaar_fingerprint": aadhaar_fp,
            "pan_fingerprint": pan_fp,
            "status": KycStatus.PENDING_VERIFICATION.value,
            "aadhaar_front_uploaded": bool(existing_own and existing_own.get("aadhaar_front_uploaded")),
            "aadhaar_back_uploaded": bool(existing_own and existing_own.get("aadhaar_back_uploaded")),
            "pan_card_uploaded": bool(existing_own and existing_own.get("pan_card_uploaded")),
            "photo_uploaded": bool(existing_own and existing_own.get("photo_uploaded")),
            "rejection_remarks": None,
            "reviewed_by": None,
            "reviewed_at": None,
            "submitted_at": existing_own.get("submitted_at") if existing_own else now,
            "updated_at": now,
        }
        firebase_service.set_document(KYC_COL, user_id, doc)
        self._notify(user_id, "KYC submitted for administrator verification.")
        return self._to_kyc_record(doc)

    async def upload_kyc_document(self, user_id: str, doc_type: str, file: UploadFile) -> KycProfileRecord:
        if doc_type not in ("aadhaar_front", "aadhaar_back", "pan_card", "photo"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid KYC document type.")
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submit KYC details before uploading documents.")
        filename = (file.filename or "doc.jpg").lower()
        if not any(filename.endswith(ext) for ext in _ALLOWED_KYC_EXTS):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only JPG, JPEG, PNG, and PDF files are permitted.")
        content = await file.read()
        if not content or len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="KYC document must be between 1 byte and 10 MB.")

        # Store privately (never expose public URL)
        storage_path = f"private-kyc/{user_id}/{doc_type}_{uuid4().hex[:8]}"
        firebase_service.upload_bytes(storage_path, content, content_type=file.content_type or "application/octet-stream")
        doc_key = f"{user_id}:{doc_type}"
        firebase_service.set_document(
            KYC_DOCS_COL,
            doc_key,
            {
                "doc_key": doc_key,
                "user_id": user_id,
                "doc_type": doc_type,
                "filename": file.filename,
                "size_bytes": len(content),
                "storage_path": storage_path,
                "uploaded_at": _now_iso(),
            },
        )
        kyc[f"{doc_type}_uploaded"] = True
        kyc["updated_at"] = _now_iso()
        firebase_service.set_document(KYC_COL, user_id, kyc)
        return self._to_kyc_record(kyc)

    def get_kyc(self, user_id: str) -> Optional[KycProfileRecord]:
        doc = firebase_service.get_document(KYC_COL, user_id)
        return self._to_kyc_record(doc) if doc else None

    def list_kyc_requests(self, status_filter: Optional[str] = None) -> List[KycProfileRecord]:
        docs = firebase_service.list_documents(KYC_COL)
        if status_filter:
            docs = [d for d in docs if d.get("status") == status_filter]
        docs.sort(key=lambda d: str(d.get("updated_at", "")), reverse=True)
        return [self._to_kyc_record(d) for d in docs]

    def get_kyc_documents_admin(self, user_id: str) -> List[Dict[str, Any]]:
        return [d for d in firebase_service.list_documents(KYC_DOCS_COL) if d.get("user_id") == user_id]

    def review_kyc(self, user_id: str, req: KycReviewRequest, admin_uid: str) -> KycProfileRecord:
        doc = firebase_service.get_document(KYC_COL, user_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC profile not found.")
        decision = req.decision.strip().lower()
        if decision not in (KycStatus.APPROVED.value, KycStatus.REJECTED.value, KycStatus.RESUBMISSION_REQUIRED.value):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid KYC review decision.")
        now = _now_iso()
        doc["status"] = decision
        doc["rejection_remarks"] = req.remarks
        doc["reviewed_by"] = admin_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now
        firebase_service.set_document(KYC_COL, user_id, doc)
        self._audit(admin_uid, f"kyc_{decision}", user_id, req.remarks or decision)
        self._notify(user_id, f"Your KYC status has been updated to: {decision.replace('_', ' ').title()}.")
        return self._to_kyc_record(doc)

    # ------------------------------------------------------------------
    # Free Trial & Paid Subscription Activation
    # ------------------------------------------------------------------
    def _require_approved_kyc(self, user_id: str) -> Dict[str, Any]:
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc or kyc.get("status") != KycStatus.APPROVED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Admin-approved KYC verification is required before activating a trial or downloading resources.",
            )
        return kyc

    def activate_free_trial(self, user_id: str) -> UserSubscriptionRecord:
        kyc = self._require_approved_kyc(user_id)
        # Check if this verified individual has already claimed a free trial
        prior_trials = [
            s for s in firebase_service.list_documents(SUBS_COL)
            if s.get("plan_code") == PlanCode.FREE_TRIAL.value
            and (
                s.get("user_id") == user_id
                or (kyc.get("aadhaar_fingerprint") and s.get("aadhaar_fingerprint") == kyc.get("aadhaar_fingerprint"))
            )
        ]
        if prior_trials:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Free trial can only be claimed once per verified individual.",
            )

        plan = self.get_plan(PlanCode.FREE_TRIAL)
        now = _now_utc()
        expires = now + timedelta(days=plan.validity_days)
        sub_id = f"sub_{uuid4().hex[:12]}"
        doc = {
            "subscription_id": sub_id,
            "user_id": user_id,
            "aadhaar_fingerprint": kyc.get("aadhaar_fingerprint"),
            "plan_code": plan.plan_code.value,
            "plan_name": plan.name,
            "price_inr": plan.price_inr,
            "daily_download_limit": plan.daily_download_limit,
            "status": "active",
            "started_at": now.isoformat(),
            "expires_at": expires.isoformat(),
            "activated_by": "self_trial",
            "payment_transaction_id": None,
        }
        firebase_service.set_document(SUBS_COL, sub_id, doc)
        self._notify(user_id, f"Free Trial activated ({plan.validity_days} days, {plan.daily_download_limit} file/day).")
        return UserSubscriptionRecord(**doc)

    def create_payment_order(self, user_id: str, req: PaymentOrderRequest) -> Dict[str, Any]:
        self._require_approved_kyc(user_id)
        if req.plan_code == PlanCode.FREE_TRIAL:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Use /subscriptions/free-trial for the Free Trial.")
        plan = self.get_plan(req.plan_code)
        order_id = f"ord_{uuid4().hex[:12]}"
        order = {
            "order_id": order_id,
            "user_id": user_id,
            "plan_code": plan.plan_code.value,
            "amount_inr": plan.price_inr,
            "currency": "INR",
            "payment_method": req.payment_method.value,
            "status": "created",
            "created_at": _now_iso(),
        }
        firebase_service.set_document(ORDERS_COL, order_id, order)
        return order

    def verify_payment_and_activate(self, user_id: str, req: PaymentVerifyRequest) -> Dict[str, Any]:
        order = firebase_service.get_document(ORDERS_COL, req.order_id)
        if not order or order.get("user_id") != user_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment order not found.")

        tx_status = req.payment_status.strip().lower()
        receipt_num = f"RCPT-{uuid4().hex[:8].upper()}" if tx_status == "paid" else None
        tx_doc = {
            "transaction_id": req.transaction_id,
            "order_id": req.order_id,
            "user_id": user_id,
            "plan_code": order["plan_code"],
            "amount_inr": order["amount_inr"],
            "payment_method": order["payment_method"],
            "payment_status": tx_status,
            "receipt_number": receipt_num,
            "created_at": _now_iso(),
        }
        firebase_service.set_document(PAYMENTS_COL, req.transaction_id, tx_doc)

        if tx_status != "paid":
            self._notify(user_id, f"Payment {tx_status} for order {req.order_id}. Subscription was not activated.")
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Payment status is '{tx_status}'. Subscriptions are activated only after confirmed payment.",
            )

        plan = self.get_plan(PlanCode(order["plan_code"]))
        # Expire previous active subscriptions without resetting today's download quota!
        for s in firebase_service.list_documents(SUBS_COL):
            if s.get("user_id") == user_id and s.get("status") == "active":
                s["status"] = "superseded"
                firebase_service.set_document(SUBS_COL, s["subscription_id"], s)

        now = _now_utc()
        expires = now + timedelta(days=plan.validity_days)
        sub_id = f"sub_{uuid4().hex[:12]}"
        sub_doc = {
            "subscription_id": sub_id,
            "user_id": user_id,
            "plan_code": plan.plan_code.value,
            "plan_name": plan.name,
            "price_inr": plan.price_inr,
            "daily_download_limit": plan.daily_download_limit,
            "status": "active",
            "started_at": now.isoformat(),
            "expires_at": expires.isoformat(),
            "activated_by": "payment_gateway",
            "payment_transaction_id": req.transaction_id,
        }
        firebase_service.set_document(SUBS_COL, sub_id, sub_doc)
        order["status"] = "paid"
        firebase_service.set_document(ORDERS_COL, req.order_id, order)
        self._notify(user_id, f"{plan.name} subscription activated! Receipt: {receipt_num}")
        return {"payment": PaymentTransactionRecord(**tx_doc), "subscription": UserSubscriptionRecord(**sub_doc)}

    def get_active_subscription(self, user_id: str) -> Optional[UserSubscriptionRecord]:
        now = _now_utc()
        subs = [s for s in firebase_service.list_documents(SUBS_COL) if s.get("user_id") == user_id]
        subs.sort(key=lambda s: str(s.get("started_at", "")), reverse=True)
        for s in subs:
            if s.get("status") == "active":
                exp = datetime.fromisoformat(s["expires_at"])
                if exp <= now:
                    s["status"] = "expired"
                    firebase_service.set_document(SUBS_COL, s["subscription_id"], s)
                    self._notify(user_id, f"Your {s.get('plan_name')} subscription has expired.")
                    continue
                return UserSubscriptionRecord(**s)
        return None

    # ------------------------------------------------------------------
    # Centralized IST Daily Download Quota (Atomic / Thread-Safe)
    # ------------------------------------------------------------------
    def check_and_consume_download_quota(self, user_id: str, resource_id: str) -> Dict[str, Any]:
        with _QUOTA_LOCK:
            self._require_approved_kyc(user_id)
            sub = self.get_active_subscription(user_id)
            if not sub:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="No active subscription or free trial. Activate a plan to download resources.",
                )

            ist_date = _ist_date_str()
            quota_key = f"{user_id}:{ist_date}"
            qdoc = firebase_service.get_document(QUOTAS_COL, quota_key) or {
                "quota_key": quota_key,
                "user_id": user_id,
                "ist_date": ist_date,
                "downloads_used": 0,
                "resource_ids": [],
            }
            used = int(qdoc.get("downloads_used", 0))
            if used >= sub.daily_download_limit:
                self._notify(user_id, f"Daily download limit ({sub.daily_download_limit}) reached for {ist_date} IST.")
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Daily download limit of {sub.daily_download_limit} file(s) reached. Quota resets at 12:00 AM IST.",
                )

            qdoc["downloads_used"] = used + 1
            qdoc["resource_ids"] = [*qdoc.get("resource_ids", []), resource_id]
            qdoc["updated_at"] = _now_iso()
            firebase_service.set_document(QUOTAS_COL, quota_key, qdoc)
            return {
                "allowed": True,
                "plan_code": sub.plan_code.value,
                "daily_limit": sub.daily_download_limit,
                "downloads_used_today": qdoc["downloads_used"],
                "remaining_today": max(0, sub.daily_download_limit - qdoc["downloads_used"]),
                "ist_date": ist_date,
                "next_reset_at_ist": _next_reset_ist_iso(),
            }

    def get_user_dashboard(self, user_id: str) -> UserDashboardSummary:
        kyc = self.get_kyc(user_id)
        sub = self.get_active_subscription(user_id)
        ist_date = _ist_date_str()
        qdoc = firebase_service.get_document(QUOTAS_COL, f"{user_id}:{ist_date}") or {}
        used = int(qdoc.get("downloads_used", 0))
        limit = sub.daily_download_limit if sub else 0
        free_trial_used = any(
            s.get("user_id") == user_id and s.get("plan_code") == PlanCode.FREE_TRIAL.value
            for s in firebase_service.list_documents(SUBS_COL)
        )
        payments = [
            PaymentTransactionRecord(**p)
            for p in firebase_service.list_documents(PAYMENTS_COL)
            if p.get("user_id") == user_id
        ]
        payments.sort(key=lambda p: p.created_at, reverse=True)
        notifs = [n for n in firebase_service.list_documents(NOTIFS_COL) if n.get("user_id") == user_id]
        notifs.sort(key=lambda n: str(n.get("created_at", "")), reverse=True)

        return UserDashboardSummary(
            user_id=user_id,
            kyc_status=kyc.status if kyc else KycStatus.NOT_SUBMITTED,
            free_trial_used=free_trial_used,
            subscription=sub,
            daily_limit=limit,
            downloads_used_today=used,
            remaining_today=max(0, limit - used),
            ist_date=ist_date,
            next_reset_at_ist=_next_reset_ist_iso(),
            payments=payments[:20],
            notifications=notifs[:20],
        )

    # ------------------------------------------------------------------
    # Admin Subscription Management & Export
    # ------------------------------------------------------------------
    def admin_list_subscriptions(self, q: Optional[str] = None) -> List[Dict[str, Any]]:
        subs = firebase_service.list_documents(SUBS_COL)
        kycs = {k["user_id"]: k for k in firebase_service.list_documents(KYC_COL)}
        ist_date = _ist_date_str()
        out = []
        for s in subs:
            uid = s.get("user_id", "")
            k = kycs.get(uid, {})
            if q and q.strip():
                term = q.strip().lower()
                if (
                    term not in str(k.get("full_name", "")).lower()
                    and term not in str(k.get("email", "")).lower()
                    and term not in str(k.get("mobile_number", "")).lower()
                    and term not in uid.lower()
                ):
                    continue
            qdoc = firebase_service.get_document(QUOTAS_COL, f"{uid}:{ist_date}") or {}
            out.append(
                {
                    **s,
                    "full_name": k.get("full_name"),
                    "email": k.get("email"),
                    "mobile_number": k.get("mobile_number"),
                    "kyc_status": k.get("status", "not_submitted"),
                    "downloads_used_today": int(qdoc.get("downloads_used", 0)),
                }
            )
        out.sort(key=lambda item: str(item.get("started_at", "")), reverse=True)
        return out

    def admin_manual_activate_or_suspend(
        self, user_id: str, action: str, plan_code: PlanCode, admin_uid: str, reason: str
    ) -> UserSubscriptionRecord:
        if action == "suspend":
            sub = self.get_active_subscription(user_id)
            if not sub:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active subscription to suspend.")
            doc = sub.model_dump(mode="json")
            doc["status"] = "suspended"
            firebase_service.set_document(SUBS_COL, sub.subscription_id, doc)
            self._audit(admin_uid, "subscription_suspended", user_id, reason)
            return UserSubscriptionRecord(**doc)

        plan = self.get_plan(plan_code)
        now = _now_utc()
        sub_id = f"sub_{uuid4().hex[:12]}"
        doc = {
            "subscription_id": sub_id,
            "user_id": user_id,
            "plan_code": plan.plan_code.value,
            "plan_name": plan.name,
            "price_inr": plan.price_inr,
            "daily_download_limit": plan.daily_download_limit,
            "status": "active",
            "started_at": now.isoformat(),
            "expires_at": (now + timedelta(days=plan.validity_days)).isoformat(),
            "activated_by": f"admin:{admin_uid}",
            "payment_transaction_id": None,
        }
        firebase_service.set_document(SUBS_COL, sub_id, doc)
        self._audit(admin_uid, "subscription_manual_activated", user_id, f"{plan.plan_code.value}: {reason}")
        return UserSubscriptionRecord(**doc)

    def _to_kyc_record(self, doc: Dict[str, Any]) -> KycProfileRecord:
        cleaned = {k: v for k, v in doc.items() if k not in ("aadhaar_fingerprint", "pan_fingerprint")}
        return KycProfileRecord(**cleaned)

    def _notify(self, user_id: str, message: str) -> None:
        nid = f"ntf_{uuid4().hex[:10]}"
        firebase_service.set_document(
            NOTIFS_COL, nid, {"notification_id": nid, "user_id": user_id, "message": message, "created_at": _now_iso()}
        )

    def _audit(self, actor_uid: str, action: str, target_uid: str, details: str) -> None:
        lid = f"log_{uuid4().hex[:10]}"
        firebase_service.set_document(
            AUDIT_COL,
            lid,
            {
                "log_id": lid,
                "actor_uid": actor_uid,
                "target_uid": target_uid,
                "previous_role": action,
                "new_role": details,
                "timestamp": _now_iso(),
            },
        )


subscription_service = SubscriptionService()

