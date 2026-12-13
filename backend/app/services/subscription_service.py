import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import io
from pathlib import Path
import re
import tempfile
import threading
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
from xml.sax.saxutils import escape as xml_escape
import zipfile

from cryptography.fernet import Fernet
from fastapi import HTTPException, UploadFile, status

from app.core.config import get_settings
from app.models.subscription import (
    DocumentForensicsReport,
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
from app.services.document_verification_engine import (
    document_verification_engine,
    hamming_distance_hex,
    verify_verhoeff,
)
from app.services.firebase_service import firebase_service
from app.services.upload_config_service import upload_config_service

IST = timezone(timedelta(hours=5, minutes=30))

PLANS_COL = "subscription_plans"
KYC_COL = "user_kyc_profiles"
KYC_DOCS_COL = "kyc_documents"
KYC_DOC_VERSIONS_COL = "kyc_document_versions"
OTP_COL = "mobile_otps"
EMAIL_OTP_COL = "email_otps"
SUBS_COL = "user_subscriptions"
ORDERS_COL = "payment_orders"
PAYMENTS_COL = "payment_transactions"
QUOTAS_COL = "daily_download_quotas"
NOTIFS_COL = "user_notifications"
ADMIN_KYC_NOTIFS_COL = "admin_kyc_notifications"
AUDIT_COL = "role_audit_logs"
ADMIN_VERIF_LOGS_COL = "admin_verification_logs"
ADMIN_ACTIVITY_HISTORY_COL = "admin_activity_history"
ACCOUNT_AUDIT_COL = "account_audit_logs"
DUPLICATE_CHECKS_COL = "duplicate_identity_checks"
WEBHOOK_EVENTS_COL = "razorpay_webhook_events"
USERS_COL = "users"
DOWNLOADS_COL = "downloads"
DOWNLOAD_REQUESTS_COL = "download_requests"

_KYC_LOCAL_VAULT: Dict[str, bytes] = {}
_KYC_VAULT_DIR = Path(__file__).resolve().parents[2] / "storage_vault" / "kyc"
_KYC_TMP_VAULT_DIR = Path(tempfile.gettempdir()) / "viba_kyc_vault"


def _get_fernet() -> Fernet:
    digest = hashlib.sha256(get_settings().API_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))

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
_NOTIF_LOCK = threading.Lock()
_KYC_NOTIF_VERSION = 0
_ALLOWED_KYC_EXTS = {".jpg", ".jpeg", ".png", ".pdf"}

_PENDING_REVIEW_STATUSES = {
    KycStatus.PENDING_VERIFICATION.value,
    KycStatus.MANUAL_REVIEW_REQUIRED.value,
    KycStatus.PROCESSING.value,
    KycStatus.DOCUMENTS_SUBMITTED.value,
    KycStatus.AI_VERIFICATION_COMPLETED.value,
    KycStatus.OFFICIAL_VERIFICATION_PENDING.value,
}

_STATUS_ALIAS_MAP = {
    "not_submitted": KycStatus.NOT_SUBMITTED.value,
    "notsubmitted": KycStatus.NOT_SUBMITTED.value,
    "documents_submitted": KycStatus.DOCUMENTS_SUBMITTED.value,
    "documentssubmitted": KycStatus.DOCUMENTS_SUBMITTED.value,
    "document_submitted": KycStatus.DOCUMENTS_SUBMITTED.value,
    "pending_verification": KycStatus.PENDING_VERIFICATION.value,
    "pendingverification": KycStatus.PENDING_VERIFICATION.value,
    "pending": KycStatus.PENDING_VERIFICATION.value,
    "processing": KycStatus.PROCESSING.value,
    "ai_verification_completed": KycStatus.AI_VERIFICATION_COMPLETED.value,
    "official_verification_pending": KycStatus.OFFICIAL_VERIFICATION_PENDING.value,
    "manual_review_required": KycStatus.MANUAL_REVIEW_REQUIRED.value,
    "approved": KycStatus.APPROVED.value,
    "verified": KycStatus.APPROVED.value,
    "rejected": KycStatus.REJECTED.value,
    "resubmission_required": KycStatus.RESUBMISSION_REQUIRED.value,
    "resubmit": KycStatus.RESUBMISSION_REQUIRED.value,
    "suspended": KycStatus.SUSPENDED.value,
}


def _bump_kyc_notif_version() -> int:
    global _KYC_NOTIF_VERSION
    with _NOTIF_LOCK:
        _KYC_NOTIF_VERSION += 1
        return _KYC_NOTIF_VERSION


def _normalize_kyc_status(raw: Any) -> str:
    if raw is None:
        return KycStatus.NOT_SUBMITTED.value
    cleaned = re.sub(r"[\s\-]+", "_", str(raw).strip().lower())
    return _STATUS_ALIAS_MAP.get(cleaned, KycStatus.PENDING_VERIFICATION.value)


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
        otp = str(int(uuid4().int % 900000) + 100000)
        firebase_service.set_document(
            OTP_COL,
            user_id,
            {"user_id": user_id, "mobile_number": digits[-10:], "otp": otp, "verified": False, "created_at": _now_iso()},
        )
        return {"mobile_number": digits[-10:], "otp_sent": True}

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

    def send_email_otp(self, user_id: str, email: str) -> Dict[str, Any]:
        clean = email.strip().lower()
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", clean):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid email address required.")
        otp = str(int(uuid4().int % 900000) + 100000)
        firebase_service.set_document(
            EMAIL_OTP_COL,
            user_id,
            {"user_id": user_id, "email": clean, "otp": otp, "verified": False, "created_at": _now_iso()},
        )
        return {"email": clean, "otp_sent": True}

    def verify_email_otp(self, user_id: str, otp: str) -> Dict[str, Any]:
        rec = firebase_service.get_document(EMAIL_OTP_COL, user_id)
        if not rec or rec.get("otp") != otp.strip():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid email OTP.")
        rec["verified"] = True
        firebase_service.set_document(EMAIL_OTP_COL, user_id, rec)
        existing_kyc = firebase_service.get_document(KYC_COL, user_id)
        if existing_kyc:
            existing_kyc["email_verified"] = True
            firebase_service.set_document(KYC_COL, user_id, existing_kyc)
        return {"email_verified": True}

    def submit_kyc(self, user_id: str, payload: KycSubmissionRequest, email_verified: bool = True) -> KycProfileRecord:
        if not payload.consent_accepted:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Identity verification consent is required under data protection policy.",
            )
        digits = re.sub(r"\D", "", payload.mobile_number)
        if len(digits) < 10:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mobile number.")
        norm_mobile = digits[-10:]

        raw_aadhaar_input = payload.aadhaar_or_vid.strip().upper()
        aadhaar_digits = re.sub(r"\D", "", raw_aadhaar_input)
        is_masked_input = bool(re.match(r"^[X*]{4}[\s-]?[X*]{4}[\s-]?\d{4}$", raw_aadhaar_input))
        aadhaar_verhoeff_ok: Optional[bool] = None
        if is_masked_input:
            aadhaar_verhoeff_ok = None
        elif len(aadhaar_digits) == 12:
            aadhaar_verhoeff_ok = verify_verhoeff(aadhaar_digits)
        elif len(aadhaar_digits) != 16 and len(raw_aadhaar_input) < 8:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Enter a valid 12-digit Aadhaar, 16-digit VID, or masked Aadhaar (XXXX-XXXX-1234).",
            )
        pan_clean = payload.pan_number.strip().upper()
        if not re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]$", pan_clean):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PAN format (expected e.g. ABCDE1234F).")

        existing_own = firebase_service.get_document(KYC_COL, user_id)
        if existing_own and existing_own.get("status") == KycStatus.SUSPENDED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is suspended. Contact an administrator.",
            )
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
            match_reasons: List[str] = []
            if other.get("aadhaar_fingerprint") == aadhaar_fp:
                match_reasons.append("aadhaar")
            if other.get("pan_fingerprint") == pan_fp:
                match_reasons.append("pan")
            if other.get("mobile_number") == norm_mobile:
                match_reasons.append("mobile")
            if other.get("email", "").lower() == payload.email.strip().lower():
                match_reasons.append("email")
            if match_reasons:
                alert_id = f"dup_{uuid4().hex[:12]}"
                firebase_service.set_document(
                    DUPLICATE_CHECKS_COL,
                    alert_id,
                    {
                        "alert_id": alert_id,
                        "attempted_user_id": user_id,
                        "matched_user_id": other.get("user_id"),
                        "match_reasons": match_reasons,
                        "attempted_email": payload.email.strip().lower(),
                        "masked_aadhaar": _mask_aadhaar(payload.aadhaar_or_vid),
                        "masked_pan": _mask_pan(pan_clean),
                        "detected_at": _now_iso(),
                    },
                )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this verified identity (Aadhaar, PAN, mobile, or email) already exists. One person may maintain only one ViBa Nexus account.",
                )

        otp_rec = firebase_service.get_document(OTP_COL, user_id)
        mobile_ok = bool(otp_rec and otp_rec.get("verified") and otp_rec.get("mobile_number") == norm_mobile)
        email_otp_rec = firebase_service.get_document(EMAIL_OTP_COL, user_id)
        email_ok = bool(
            email_verified
            or (email_otp_rec and email_otp_rec.get("verified") and email_otp_rec.get("email") == payload.email.strip().lower())
        )

        now = _now_iso()
        retention_days = max(30, int(get_settings().KYC_RETENTION_DAYS))
        retention_expires = (_now_utc() + timedelta(days=retention_days)).isoformat()
        kyc_id = existing_own.get("kyc_id") if existing_own else f"kyc_{uuid4().hex[:12]}"
        doc = {
            **dict(existing_own or {}),
            "kyc_id": kyc_id,
            "user_id": user_id,
            "full_name": payload.full_name.strip(),
            "mobile_number": norm_mobile,
            "mobile_verified": mobile_ok,
            "email": payload.email.strip().lower(),
            "email_verified": email_ok,
            "aadhaar_masked": _mask_aadhaar(payload.aadhaar_or_vid),
            "pan_masked": _mask_pan(pan_clean),
            "aadhaar_verhoeff_valid": aadhaar_verhoeff_ok,
            "date_of_birth": payload.date_of_birth.strip() if payload.date_of_birth else (existing_own.get("date_of_birth") if existing_own else None),
            "aadhaar_fingerprint": aadhaar_fp,
            "pan_fingerprint": pan_fp,
            "status": (
                existing_own.get("status", KycStatus.PROCESSING.value)
                if existing_own and existing_own.get("status") not in (KycStatus.REJECTED.value, KycStatus.RESUBMISSION_REQUIRED.value)
                else KycStatus.PROCESSING.value
            ),
            "aadhaar_front_uploaded": bool(existing_own and existing_own.get("aadhaar_front_uploaded")),
            "aadhaar_back_uploaded": bool(existing_own and existing_own.get("aadhaar_back_uploaded")),
            "pan_card_uploaded": bool(existing_own and existing_own.get("pan_card_uploaded")),
            "photo_uploaded": bool(existing_own and existing_own.get("photo_uploaded")),
            "e_aadhaar_uploaded": bool(existing_own and existing_own.get("e_aadhaar_uploaded")),
            "e_pan_uploaded": bool(existing_own and existing_own.get("e_pan_uploaded")),
            "consent_accepted": True,
            "third_party_ai_consent": bool(payload.third_party_ai_consent),
            "consent_timestamp": now,
            "submitted_at": existing_own.get("submitted_at") if existing_own else now,
            "updated_at": now,
            "retention_expires_at": retention_expires,
        }
        firebase_service.set_document(KYC_COL, user_id, doc)
        self._notify(user_id, "Identity verification details submitted. Upload Aadhaar and PAN documents to complete verification.")
        return self._to_kyc_record(doc, include_internal_ai=False)

    async def upload_kyc_document(
        self,
        user_id: str,
        doc_type: str,
        file: UploadFile,
        pdf_password: Optional[str] = None,
    ) -> KycProfileRecord:
        allowed_doc_types = ("aadhaar_front", "aadhaar_back", "e_aadhaar", "pan_card", "e_pan", "photo")
        if doc_type not in allowed_doc_types:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid KYC document type.")
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc:
            user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
            now_init = _now_iso()
            kyc = {
                "kyc_id": f"kyc_{uuid4().hex[:12]}",
                "user_id": user_id,
                "full_name": str(user_doc.get("full_name") or user_doc.get("email") or "Customer"),
                "mobile_number": str(user_doc.get("mobile_number") or ""),
                "mobile_verified": False,
                "email": str(user_doc.get("email") or "").strip().lower(),
                "email_verified": bool(user_doc.get("email_verified", False)),
                "aadhaar_masked": "XXXX-XXXX-XXXX",
                "pan_masked": "XXXXX0000X",
                "status": KycStatus.DOCUMENTS_SUBMITTED.value,
                "consent_accepted": True,
                "submitted_at": now_init,
                "updated_at": now_init,
            }
        else:
            kyc = dict(kyc)
        filename = (file.filename or "doc.jpg").lower()
        content = await file.read()
        upload_config_service.validate_upload(
            doc_type=doc_type,
            filename=filename,
            declared_content_type=file.content_type,
            content=content,
        )

        self._validate_and_scan_kyc_bytes(filename, content)

        # Run AI/ML Document Authenticity, OCR, Quality & Forensics Analysis (never consumes download credits)
        try:
            report = document_verification_engine.analyze_document(
                doc_type=doc_type,
                filename=filename,
                content=content,
                pdf_password=pdf_password,
            )
        except Exception:
            report = DocumentForensicsReport(
                doc_type=doc_type,
                detected_class=doc_type,
                class_confidence=0.0,
                ocr_status="error",
                ocr_confidence=0.0,
                quality_passed=True,
                layout_valid=True,
                file_sha256=hashlib.sha256(content).hexdigest(),
                risk_indicators=["analysis_fallback_manual_review"],
                analyzed_at=_now_iso(),
            )

        # Duplicate document detection across other users (SHA-256 & perceptual dHash)
        dup_users: List[str] = []
        for existing_doc in firebase_service.list_documents(KYC_DOCS_COL):
            other_uid = existing_doc.get("user_id")
            if not other_uid or other_uid == user_id:
                continue
            other_sha = existing_doc.get("file_sha256")
            other_dhash = existing_doc.get("perceptual_dhash")
            if other_sha and other_sha == report.file_sha256:
                dup_users.append(str(other_uid))
            elif report.perceptual_dhash and other_dhash:
                try:
                    if hamming_distance_hex(report.perceptual_dhash, other_dhash) <= 6:
                        dup_users.append(str(other_uid))
                except Exception:
                    pass
        if dup_users:
            dup_users = list(dict.fromkeys(dup_users))
            report.duplicate_doc_detected = True
            report.duplicate_user_ids = dup_users
            report.risk_indicators.append("reused_document_across_accounts")
            alert_id = f"dup_{uuid4().hex[:12]}"
            firebase_service.set_document(
                DUPLICATE_CHECKS_COL,
                alert_id,
                {
                    "alert_id": alert_id,
                    "attempted_user_id": user_id,
                    "matched_user_id": dup_users[0],
                    "match_reasons": ["reused_document_file"],
                    "attempted_email": kyc.get("email", ""),
                    "masked_aadhaar": kyc.get("aadhaar_masked", ""),
                    "masked_pan": kyc.get("pan_masked", ""),
                    "doc_type": doc_type,
                    "detected_at": _now_iso(),
                },
            )

        # Encrypt KYC document at rest and store privately (never expose public URL)
        encrypted_bytes = _get_fernet().encrypt(content)
        storage_path = f"private-kyc/{user_id}/{doc_type}_{uuid4().hex[:8]}.enc"
        uploaded_url = firebase_service.upload_bytes(
            storage_path, encrypted_bytes, content_type="application/octet-stream"
        )
        if not uploaded_url:
            _KYC_LOCAL_VAULT[storage_path] = encrypted_bytes
            for base_dir in (_KYC_VAULT_DIR, _KYC_TMP_VAULT_DIR):
                try:
                    vault_file = base_dir / user_id / Path(storage_path).name
                    vault_file.parent.mkdir(parents=True, exist_ok=True)
                    vault_file.write_bytes(encrypted_bytes)
                    break
                except OSError:
                    continue

        doc_key = f"{user_id}:{doc_type}"
        now_ts = _now_iso()
        # Preserve previous uploaded document versions in KYC_DOC_VERSIONS_COL
        for prev_v in firebase_service.list_documents(KYC_DOC_VERSIONS_COL):
            if prev_v.get("user_id") == user_id and prev_v.get("doc_type") == doc_type and prev_v.get("is_current"):
                prev_v["is_current"] = False
                firebase_service.set_document(KYC_DOC_VERSIONS_COL, str(prev_v["version_id"]), prev_v)

        version_id = f"ver_{uuid4().hex[:10]}"
        doc_meta = {
            "doc_key": doc_key,
            "version_id": version_id,
            "user_id": user_id,
            "doc_type": doc_type,
            "filename": file.filename,
            "content_type": file.content_type or "application/octet-stream",
            "size_bytes": len(content),
            "storage_path": storage_path,
            "encrypted": True,
            "is_current": True,
            "file_sha256": report.file_sha256,
            "perceptual_dhash": report.perceptual_dhash,
            "forensics_report": report.model_dump(mode="json"),
            "uploaded_at": now_ts,
        }
        firebase_service.set_document(KYC_DOCS_COL, doc_key, doc_meta)
        firebase_service.set_document(KYC_DOC_VERSIONS_COL, version_id, doc_meta)
        kyc[f"{doc_type}_uploaded"] = True
        reports_map = dict(kyc.get("document_reports") or {})
        reports_map[doc_type] = report.model_dump(mode="json")
        kyc["document_reports"] = reports_map
        kyc["updated_at"] = _now_iso()
        firebase_service.set_document(KYC_COL, user_id, kyc)

        return self.evaluate_kyc_documents(user_id)

    def evaluate_kyc_documents(
        self,
        user_id: str,
        actor_uid: str = "ai_verification_engine",
        include_internal_ai: bool = True,
    ) -> KycProfileRecord:
        """Run cross-document matching, authoritative checks, fraud scoring, and decision engine."""
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC profile not found.")

        raw_reports = dict(kyc.get("document_reports") or {})
        parsed_reports: Dict[str, DocumentForensicsReport] = {}
        dup_doc_users: List[str] = []
        for k, v in raw_reports.items():
            try:
                rep = DocumentForensicsReport(**v)
                parsed_reports[k] = rep
                if rep.duplicate_doc_detected:
                    dup_doc_users.extend(rep.duplicate_user_ids)
            except Exception:
                pass

        dup_identity = any(
            a.get("attempted_user_id") == user_id for a in firebase_service.list_documents(DUPLICATE_CHECKS_COL)
        )

        eval_result = document_verification_engine.evaluate_application(
            kyc_doc=kyc,
            reports=parsed_reports,
            duplicate_doc_users=list(dict.fromkeys(dup_doc_users)),
            duplicate_identity_alert=dup_identity,
        )

        previous_status = str(kyc.get("status", KycStatus.PROCESSING.value))
        # Preserve admin-suspended state if already suspended
        if previous_status == KycStatus.SUSPENDED.value:
            new_status = KycStatus.SUSPENDED.value
        else:
            new_status = eval_result["status"]

        kyc["status"] = new_status
        kyc["risk_score"] = eval_result["risk_score"]
        kyc["risk_level"] = eval_result["risk_level"]
        kyc["risk_indicators"] = eval_result["risk_indicators"]
        kyc["decision_reasons"] = eval_result["decision_reasons"]
        kyc["ai_explanation"] = eval_result["ai_explanation"]
        kyc["ocr_status"] = eval_result["ocr_status"]
        kyc["authenticity_status"] = eval_result["authenticity_status"]
        kyc["aadhaar_verification_result"] = eval_result["aadhaar_verification_result"]
        kyc["pan_verification_result"] = eval_result["pan_verification_result"]
        kyc["aadhaar_official_status"] = eval_result["aadhaar_official_status"]
        kyc["pan_official_status"] = eval_result["pan_official_status"]
        kyc["duplicate_alert"] = bool(dup_identity or dup_doc_users)
        kyc["cross_document_match"] = eval_result["cross_document_match"]
        kyc["document_reports"] = eval_result["document_reports"]
        kyc["evaluated_at"] = eval_result["evaluated_at"]
        kyc["updated_at"] = _now_iso()
        firebase_service.set_document(KYC_COL, user_id, kyc)

        if new_status == KycStatus.APPROVED.value:
            self._set_user_account_status(user_id, "active")

        has_uploaded_docs = any(
            bool(kyc.get(flag))
            for flag in (
                "aadhaar_front_uploaded",
                "aadhaar_back_uploaded",
                "e_aadhaar_uploaded",
                "pan_card_uploaded",
                "e_pan_uploaded",
            )
        )
        if has_uploaded_docs and new_status in _PENDING_REVIEW_STATUSES:
            self._upsert_admin_kyc_notification(kyc)

        self._log_admin_verification(
            user_id=user_id,
            kyc_id=str(kyc.get("kyc_id", "")),
            previous_status=previous_status,
            new_status=new_status,
            decision=new_status,
            remarks=eval_result["ai_explanation"][:500],
            admin_uid=actor_uid,
        )
        return self._to_kyc_record(kyc, include_internal_ai=include_internal_ai)

    def _validate_and_scan_kyc_bytes(self, filename: str, content: bytes) -> None:
        """Verify file magic bytes match extension and scan for embedded scripts/malware signatures."""
        if filename.endswith((".jpg", ".jpeg")):
            if not content.startswith(b"\xff\xd8\xff"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="File content does not match JPEG signature.",
                )
        elif filename.endswith(".png"):
            if not content.startswith(b"\x89PNG\r\n\x1a\n"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="File content does not match PNG signature.",
                )
        elif filename.endswith(".pdf"):
            if not content.startswith(b"%PDF-"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="File content does not match PDF signature.",
                )

        # Malware / executable / embedded active-content scan
        if content.startswith(b"MZ"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Executable files are rejected by security scan.",
            )
        lowered = content[:65536].lower()
        for sig in (
            b"eicar-standard-antivirus-test-file",
            b"<script",
            b"<?php",
            b"/javascript",
            b"/launch",
        ):
            if sig in lowered:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Document failed security malware/script scan.",
                )

    def get_kyc_document_bytes_admin(
        self,
        user_id: str,
        doc_type: str,
        admin_uid: Optional[str] = None,
        version_id: Optional[str] = None,
    ) -> Tuple[bytes, str, str]:
        if version_id:
            meta = firebase_service.get_document(KYC_DOC_VERSIONS_COL, version_id)
            if not meta or meta.get("user_id") != user_id:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC document version not found.")
        else:
            doc_key = f"{user_id}:{doc_type}"
            meta = firebase_service.get_document(KYC_DOCS_COL, doc_key)
            if not meta:
                matching_versions = [
                    v
                    for v in firebase_service.list_documents(KYC_DOC_VERSIONS_COL)
                    if v.get("user_id") == user_id and v.get("doc_type") == doc_type
                ]
                matching_versions.sort(key=lambda v: str(v.get("uploaded_at", "")), reverse=True)
                meta = matching_versions[0] if matching_versions else None
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC document not found.")
        storage_path = str(meta.get("storage_path", ""))
        raw = firebase_service.download_storage_bytes(storage_path)
        if raw is None:
            raw = _KYC_LOCAL_VAULT.get(storage_path)
        if raw is None:
            for base_dir in (_KYC_VAULT_DIR, _KYC_TMP_VAULT_DIR):
                vault_file = base_dir / user_id / Path(storage_path).name
                if vault_file.exists():
                    raw = vault_file.read_bytes()
                    break
        if raw is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Encrypted KYC document bytes unavailable.")
        if meta.get("encrypted"):
            raw = _get_fernet().decrypt(raw)
        if admin_uid:
            self._audit(admin_uid, f"view_kyc_document:{doc_type}", user_id, f"Admin accessed {doc_type} document.")
            self._record_admin_activity(
                actor_uid=admin_uid,
                action="view_or_download_kyc_document",
                customer_id=user_id,
                affected_record=f"kyc_document:{doc_type}",
                previous_value=None,
                updated_value=str(meta.get("filename", doc_type)),
                reason="Admin document inspection/download",
                related_id=str(meta.get("version_id") or meta.get("doc_key") or ""),
            )
        return raw, str(meta.get("content_type", "application/octet-stream")), str(meta.get("filename", f"{doc_type}.bin"))

    def get_kyc(self, user_id: str) -> Optional[KycProfileRecord]:
        doc = firebase_service.get_document(KYC_COL, user_id)
        return self._to_kyc_record(doc, include_internal_ai=False) if doc else None

    def list_kyc_requests(self, status_filter: Optional[str] = None) -> List[KycProfileRecord]:
        docs_by_uid: Dict[str, Dict[str, Any]] = {}
        for d in firebase_service.list_documents(KYC_COL):
            uid = str(d.get("user_id") or "")
            if uid:
                docs_by_uid[uid] = dict(d)

        # Ensure every customer with uploaded documents in kyc_documents / kyc_document_versions
        # is visible in Admin KYC even if user_kyc_profiles flags or profile doc are out of sync.
        all_uploaded_docs = (
            firebase_service.list_documents(KYC_DOCS_COL)
            + firebase_service.list_documents(KYC_DOC_VERSIONS_COL)
        )
        valid_flags = {
            "aadhaar_front",
            "aadhaar_back",
            "e_aadhaar",
            "pan_card",
            "e_pan",
            "photo",
        }
        users_cache: Optional[Dict[str, Dict[str, Any]]] = None
        for udoc in all_uploaded_docs:
            uid = str(udoc.get("user_id") or "")
            if not uid and ":" in str(udoc.get("doc_key") or ""):
                uid = str(udoc.get("doc_key")).split(":", 1)[0]
            if not uid:
                continue
            doc_type = str(udoc.get("doc_type") or "").strip().lower()
            uploaded_at = str(udoc.get("uploaded_at") or _now_iso())
            if uid not in docs_by_uid:
                if users_cache is None:
                    users_cache = {
                        str(u["uid"]): u for u in firebase_service.list_documents(USERS_COL) if u.get("uid")
                    }
                u = users_cache.get(uid, {})
                docs_by_uid[uid] = {
                    "kyc_id": f"kyc_{uid[:12]}",
                    "user_id": uid,
                    "full_name": str(u.get("full_name") or u.get("email") or uid),
                    "mobile_number": str(u.get("mobile_number") or ""),
                    "email": str(u.get("email") or ""),
                    "email_verified": bool(u.get("email_verified", False)),
                    "aadhaar_masked": "XXXX-XXXX-XXXX",
                    "pan_masked": "XXXXX0000X",
                    "status": KycStatus.DOCUMENTS_SUBMITTED.value,
                    "submitted_at": uploaded_at,
                    "updated_at": uploaded_at,
                }
            rec = docs_by_uid[uid]
            if doc_type in valid_flags:
                rec[f"{doc_type}_uploaded"] = True
            if _normalize_kyc_status(rec.get("status")) == KycStatus.NOT_SUBMITTED.value:
                rec["status"] = KycStatus.DOCUMENTS_SUBMITTED.value
            if uploaded_at > str(rec.get("updated_at") or ""):
                rec["updated_at"] = uploaded_at

        docs = list(docs_by_uid.values())
        if status_filter and status_filter.strip():
            norm_filter = _normalize_kyc_status(status_filter)
            if norm_filter == KycStatus.PENDING_VERIFICATION.value:
                docs = [
                    d
                    for d in docs
                    if _normalize_kyc_status(d.get("status")) in _PENDING_REVIEW_STATUSES
                ]
            elif norm_filter == KycStatus.DOCUMENTS_SUBMITTED.value:
                docs = [
                    d
                    for d in docs
                    if _normalize_kyc_status(d.get("status")) == KycStatus.DOCUMENTS_SUBMITTED.value
                    or (
                        _normalize_kyc_status(d.get("status")) in _PENDING_REVIEW_STATUSES
                        and any(
                            bool(d.get(f))
                            for f in (
                                "aadhaar_front_uploaded",
                                "aadhaar_back_uploaded",
                                "e_aadhaar_uploaded",
                                "pan_card_uploaded",
                                "e_pan_uploaded",
                            )
                        )
                    )
                ]
            else:
                docs = [d for d in docs if _normalize_kyc_status(d.get("status")) == norm_filter]
        docs.sort(key=lambda d: str(d.get("updated_at") or d.get("submitted_at") or ""), reverse=True)
        records: List[KycProfileRecord] = []
        for d in docs:
            try:
                records.append(self._to_kyc_record(d))
            except Exception:
                continue
        return records

    def get_kyc_documents_admin(self, user_id: str) -> List[Dict[str, Any]]:
        def _belongs(d: Dict[str, Any]) -> bool:
            if d.get("user_id") == user_id:
                return True
            dk = str(d.get("doc_key") or "")
            return dk.startswith(f"{user_id}:")

        versions = [v for v in firebase_service.list_documents(KYC_DOC_VERSIONS_COL) if _belongs(v)]
        current_docs = [d for d in firebase_service.list_documents(KYC_DOCS_COL) if _belongs(d)]
        seen_paths = {str(v.get("storage_path")) for v in versions if v.get("storage_path")}
        combined = list(versions)
        for d in current_docs:
            if str(d.get("storage_path")) not in seen_paths:
                combined.append({**d, "is_current": True})
        normalized: List[Dict[str, Any]] = []
        for item in combined:
            doc_type = str(item.get("doc_type") or "")
            normalized.append({
                **item,
                "user_id": item.get("user_id") or user_id,
                "doc_type": doc_type,
                "filename": str(item.get("filename") or f"{doc_type or 'document'}"),
                "size_bytes": int(item.get("size_bytes") or 0),
                "uploaded_at": str(item.get("uploaded_at") or ""),
            })
        normalized.sort(key=lambda d: (not bool(d.get("is_current", True)), str(d.get("uploaded_at", ""))), reverse=False)
        normalized.sort(key=lambda d: str(d.get("uploaded_at", "")), reverse=True)
        return normalized

    def review_kyc(self, user_id: str, req: KycReviewRequest, admin_uid: str) -> KycProfileRecord:
        doc = firebase_service.get_document(KYC_COL, user_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC profile not found.")
        decision = req.decision.strip().lower()
        if decision not in (
            KycStatus.APPROVED.value,
            KycStatus.REJECTED.value,
            KycStatus.RESUBMISSION_REQUIRED.value,
            KycStatus.SUSPENDED.value,
        ):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid KYC review decision.")
        previous_status = str(doc.get("status", KycStatus.PENDING_VERIFICATION.value))
        now = _now_iso()
        doc["status"] = decision
        doc["rejection_remarks"] = req.remarks
        doc["reviewed_by"] = admin_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now

        if decision == KycStatus.SUSPENDED.value:
            self._set_user_account_status(user_id, "suspended")
            self._suspend_active_subscriptions(user_id)
        elif decision == KycStatus.APPROVED.value:
            doc["aadhaar_verification_result"] = "approved"
            doc["pan_verification_result"] = "approved"
            self._set_user_account_status(user_id, "active")

        tx_ops: List[tuple] = [(KYC_COL, user_id, doc)]
        if decision in (
            KycStatus.APPROVED.value,
            KycStatus.REJECTED.value,
            KycStatus.RESUBMISSION_REQUIRED.value,
        ):
            tx_ops.extend(
                self._build_complete_kyc_notification_ops(
                    user_id=user_id,
                    action_taken=decision,
                    kyc_status=decision,
                    admin_uid=admin_uid,
                    now_iso=now,
                )
            )
        firebase_service.run_transaction_updates(tx_ops)
        if len(tx_ops) > 1:
            _bump_kyc_notif_version()

        self._log_admin_verification(
            user_id=user_id,
            kyc_id=str(doc.get("kyc_id", "")),
            previous_status=previous_status,
            new_status=decision,
            decision=decision,
            remarks=req.remarks or "",
            admin_uid=admin_uid,
        )
        self._audit(admin_uid, f"kyc_{decision}", user_id, req.remarks or decision)
        self._record_admin_activity(
            actor_uid=admin_uid,
            action=f"kyc_{decision}",
            customer_id=user_id,
            affected_record="user_kyc_profile",
            previous_value=previous_status,
            updated_value=decision,
            reason=req.remarks or decision,
            related_id=str(doc.get("kyc_id", "")),
        )
        self._sync_user_kyc_status(user_id, decision)
        self._notify(user_id, f"Your KYC status has been updated to: {decision.replace('_', ' ').title()}.")
        return self._to_kyc_record(doc)

    def verify_kyc_document_group(
        self,
        user_id: str,
        doc_group: str,
        decision: str,
        remarks: Optional[str],
        admin_uid: str,
    ) -> KycProfileRecord:
        doc = firebase_service.get_document(KYC_COL, user_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC profile not found.")
        group = doc_group.strip().lower()
        if group not in ("aadhaar", "pan"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="doc_group must be 'aadhaar' or 'pan'.")
        dec = decision.strip().lower()
        if dec not in ("approved", "rejected", "resubmission_required"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid document verification decision.")

        previous_status = str(doc.get("status", KycStatus.PENDING_VERIFICATION.value))
        now = _now_iso()
        field = "aadhaar_verification_result" if group == "aadhaar" else "pan_verification_result"
        doc[field] = dec
        doc["reviewed_by"] = admin_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now
        if remarks:
            doc["rejection_remarks"] = remarks

        aadhaar_res = str(doc.get("aadhaar_verification_result") or "").lower()
        pan_res = str(doc.get("pan_verification_result") or "").lower()
        if dec in ("rejected", "resubmission_required"):
            doc["status"] = dec
        elif aadhaar_res == "approved" and pan_res == "approved":
            doc["status"] = KycStatus.APPROVED.value
            self._set_user_account_status(user_id, "active")
        else:
            doc["status"] = KycStatus.MANUAL_REVIEW_REQUIRED.value

        new_status = str(doc["status"])
        tx_ops: List[tuple] = [(KYC_COL, user_id, doc)]
        if new_status in (
            KycStatus.APPROVED.value,
            KycStatus.REJECTED.value,
            KycStatus.RESUBMISSION_REQUIRED.value,
        ):
            tx_ops.extend(
                self._build_complete_kyc_notification_ops(
                    user_id=user_id,
                    action_taken=f"{group}_{dec}",
                    kyc_status=new_status,
                    admin_uid=admin_uid,
                    now_iso=now,
                )
            )
        firebase_service.run_transaction_updates(tx_ops)
        if len(tx_ops) > 1:
            _bump_kyc_notif_version()
        self._log_admin_verification(
            user_id=user_id,
            kyc_id=str(doc.get("kyc_id", "")),
            previous_status=previous_status,
            new_status=new_status,
            decision=f"{group}_{dec}",
            remarks=remarks or f"{group.upper()} {dec}",
            admin_uid=admin_uid,
        )
        self._audit(admin_uid, f"kyc_{group}_{dec}", user_id, remarks or f"{group.upper()} {dec}")
        self._record_admin_activity(
            actor_uid=admin_uid,
            action=f"kyc_{group}_{dec}",
            customer_id=user_id,
            affected_record=f"kyc_{group}_verification",
            previous_value=previous_status,
            updated_value=new_status,
            reason=remarks or f"{group.upper()} {dec}",
            related_id=str(doc.get("kyc_id", "")),
        )
        self._sync_user_kyc_status(user_id, new_status)
        self._notify(user_id, f"Your {group.upper()} verification status has been updated to: {dec.replace('_', ' ').title()}.")
        return self._to_kyc_record(doc)

    def _sync_user_kyc_status(self, user_id: str, kyc_status: str) -> None:
        user_doc = firebase_service.get_document(USERS_COL, user_id)
        if user_doc:
            user_doc["kyc_status"] = kyc_status
            user_doc["updated_at"] = _now_iso()
            firebase_service.set_document(USERS_COL, user_id, user_doc)

    def _set_user_account_status(self, user_id: str, account_status: str) -> None:
        now = _now_iso()
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {"uid": user_id}
        user_doc.setdefault("email", "")
        user_doc.setdefault("created_at", now)
        user_doc["account_status"] = account_status
        user_doc["updated_at"] = now
        firebase_service.set_document(USERS_COL, user_id, user_doc)

    def _suspend_active_subscriptions(self, user_id: str) -> None:
        for s in firebase_service.list_documents(SUBS_COL):
            if s.get("user_id") == user_id and s.get("status") == "active":
                s["status"] = "suspended"
                firebase_service.set_document(SUBS_COL, s["subscription_id"], s)

    def _log_admin_verification(
        self,
        user_id: str,
        kyc_id: str,
        previous_status: str,
        new_status: str,
        decision: str,
        remarks: str,
        admin_uid: str,
    ) -> None:
        vid = f"verif_{uuid4().hex[:12]}"
        firebase_service.set_document(
            ADMIN_VERIF_LOGS_COL,
            vid,
            {
                "log_id": vid,
                "user_id": user_id,
                "kyc_id": kyc_id,
                "previous_status": previous_status,
                "new_status": new_status,
                "decision": decision,
                "remarks": remarks,
                "admin_uid": admin_uid,
                "timestamp": _now_iso(),
            },
        )

    def suspend_customer_account(self, user_id: str, reason: str, admin_uid: str) -> Dict[str, Any]:
        self._set_user_account_status(user_id, "suspended")
        self._suspend_active_subscriptions(user_id)
        kyc = firebase_service.get_document(KYC_COL, user_id)
        prev_status = kyc.get("status", KycStatus.NOT_SUBMITTED.value) if kyc else KycStatus.NOT_SUBMITTED.value
        if kyc:
            kyc["previous_status"] = prev_status
            kyc["status"] = KycStatus.SUSPENDED.value
            kyc["rejection_remarks"] = reason
            kyc["reviewed_by"] = admin_uid
            kyc["reviewed_at"] = _now_iso()
            kyc["updated_at"] = _now_iso()
            firebase_service.set_document(KYC_COL, user_id, kyc)
            self._log_admin_verification(
                user_id=user_id,
                kyc_id=str(kyc.get("kyc_id", "")),
                previous_status=str(prev_status),
                new_status=KycStatus.SUSPENDED.value,
                decision="suspended",
                remarks=reason,
                admin_uid=admin_uid,
            )
        self._audit(admin_uid, "account_suspended", user_id, reason)
        self._record_admin_activity(
            actor_uid=admin_uid,
            action="account_suspended",
            customer_id=user_id,
            affected_record="user_account_status",
            previous_value=str(prev_status),
            updated_value="suspended",
            reason=reason,
        )
        self._notify(user_id, f"Your account has been suspended by an administrator. Reason: {reason}")
        return {"user_id": user_id, "account_status": "suspended", "reason": reason}

    def reactivate_customer_account(self, user_id: str, reason: str, admin_uid: str) -> Dict[str, Any]:
        self._set_user_account_status(user_id, "active")
        kyc = firebase_service.get_document(KYC_COL, user_id)
        restored_status = KycStatus.NOT_SUBMITTED.value
        if kyc:
            prev = kyc.get("previous_status")
            restored_status = (
                prev
                if prev and prev != KycStatus.SUSPENDED.value
                else (KycStatus.APPROVED.value if kyc.get("reviewed_at") else KycStatus.PENDING_VERIFICATION.value)
            )
            kyc["status"] = restored_status
            kyc["updated_at"] = _now_iso()
            firebase_service.set_document(KYC_COL, user_id, kyc)
            self._log_admin_verification(
                user_id=user_id,
                kyc_id=str(kyc.get("kyc_id", "")),
                previous_status=KycStatus.SUSPENDED.value,
                new_status=restored_status,
                decision="reactivated",
                remarks=reason,
                admin_uid=admin_uid,
            )
        self._audit(admin_uid, "account_reactivated", user_id, reason)
        self._record_admin_activity(
            actor_uid=admin_uid,
            action="account_reactivated",
            customer_id=user_id,
            affected_record="user_account_status",
            previous_value="suspended",
            updated_value=str(restored_status),
            reason=reason,
        )
        self._notify(user_id, "Your account has been reactivated by an administrator.")
        return {"user_id": user_id, "account_status": "active", "kyc_status": restored_status}

    # ------------------------------------------------------------------
    # Free Trial & Paid Subscription Activation
    # ------------------------------------------------------------------
    def _is_admin_uid(self, user_id: str) -> bool:
        if not user_id:
            return False
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
        role = str(user_doc.get("role") or "").strip().lower()
        if role in ("admin", "super_admin"):
            return True
        email = str(user_doc.get("email") or "").strip().lower()
        return bool(email and email in get_settings().super_admin_email_set)

    def _require_approved_kyc(self, user_id: str) -> Dict[str, Any]:
        if self._is_admin_uid(user_id):
            return {"user_id": user_id, "status": KycStatus.APPROVED.value}
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
        if user_doc.get("account_status") == "suspended":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account is suspended. Downloads and trial activation are disabled.",
            )
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc or kyc.get("status") != KycStatus.APPROVED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approved identity verification (KYC) is required before activating a trial or downloading resources.",
            )
        return kyc

    def _ensure_free_trial_on_approval(self, user_id: str) -> None:
        """Automatically activate the 14-day free trial once when KYC is approved and no subscription exists."""
        kyc = firebase_service.get_document(KYC_COL, user_id)
        if not kyc or kyc.get("status") != KycStatus.APPROVED.value:
            return
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
        if user_doc.get("account_status") == "suspended":
            return
        if self.get_active_subscription(user_id):
            return
        prior_trials = [
            s for s in firebase_service.list_documents(SUBS_COL)
            if s.get("plan_code") == PlanCode.FREE_TRIAL.value
            and (
                s.get("user_id") == user_id
                or (kyc.get("aadhaar_fingerprint") and s.get("aadhaar_fingerprint") == kyc.get("aadhaar_fingerprint"))
                or (kyc.get("pan_fingerprint") and s.get("pan_fingerprint") == kyc.get("pan_fingerprint"))
            )
        ]
        if prior_trials:
            return
        try:
            self.activate_free_trial(user_id)
        except HTTPException:
            pass

    def check_download_permission(self, user_id: str) -> Dict[str, Any]:
        """Evaluate all 5 download permission prerequisites without consuming quota."""
        if self._is_admin_uid(user_id):
            return {
                "download_allowed": True,
                "kyc_status": KycStatus.APPROVED.value,
                "account_status": "active",
                "subscription_active": True,
                "subscription_expired": False,
                "plan_code": "admin_unlimited",
                "daily_limit": 999999,
                "downloads_used_today": 0,
                "remaining_today": 999999,
                "next_reset_at_ist": _next_reset_ist_iso(),
                "reasons": [],
            }
        self._ensure_free_trial_on_approval(user_id)
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
        account_status = str(user_doc.get("account_status", "active"))
        kyc = firebase_service.get_document(KYC_COL, user_id)
        kyc_status = str(kyc.get("status", KycStatus.NOT_SUBMITTED.value)) if kyc else KycStatus.NOT_SUBMITTED.value
        sub = self.get_active_subscription(user_id)
        all_user_subs = [s for s in firebase_service.list_documents(SUBS_COL) if s.get("user_id") == user_id]
        subscription_expired = bool(not sub and any(s.get("status") == "expired" for s in all_user_subs))
        ist_date = _ist_date_str()
        qdoc = self._get_or_init_quota_doc(user_id, ist_date)
        used = int(qdoc.get("downloads_used", 0))
        reserved = len(qdoc.get("reserved_ids", []))
        daily_limit = sub.daily_download_limit if sub else 0
        remaining = max(0, daily_limit - used - reserved)
        next_reset = _next_reset_ist_iso()

        reasons: List[str] = []
        if kyc_status != KycStatus.APPROVED.value:
            reasons.append(f"Identity verification status is '{kyc_status}', must be 'approved'.")
        if account_status == "suspended":
            reasons.append("Account is suspended.")
        if not sub:
            reasons.append("No active 14-day free trial or paid subscription.")
        if sub and remaining <= 0:
            reasons.append(f"Daily download limit ({daily_limit}) reached for {ist_date} IST.")

        return {
            "download_allowed": len(reasons) == 0,
            "kyc_status": kyc_status,
            "account_status": account_status,
            "subscription_active": bool(sub),
            "subscription_expired": subscription_expired,
            "plan_code": sub.plan_code.value if sub else None,
            "daily_limit": daily_limit,
            "downloads_used_today": used,
            "remaining_today": remaining,
            "next_reset_at_ist": next_reset,
            "reasons": reasons,
        }

    def activate_free_trial(self, user_id: str) -> UserSubscriptionRecord:
        kyc = self._require_approved_kyc(user_id)
        # Check if this verified individual has already claimed a free trial
        prior_trials = [
            s for s in firebase_service.list_documents(SUBS_COL)
            if s.get("plan_code") == PlanCode.FREE_TRIAL.value
            and (
                s.get("user_id") == user_id
                or (kyc.get("aadhaar_fingerprint") and s.get("aadhaar_fingerprint") == kyc.get("aadhaar_fingerprint"))
                or (kyc.get("pan_fingerprint") and s.get("pan_fingerprint") == kyc.get("pan_fingerprint"))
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
            "pan_fingerprint": kyc.get("pan_fingerprint"),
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

    def attach_razorpay_order_id(self, internal_order_id: str, razorpay_order_id: str) -> None:
        order = firebase_service.get_document(ORDERS_COL, internal_order_id)
        if order:
            order["razorpay_order_id"] = razorpay_order_id
            firebase_service.set_document(ORDERS_COL, internal_order_id, order)

    def find_order_by_razorpay_order_id(self, razorpay_order_id: str) -> Optional[Dict[str, Any]]:
        for order in firebase_service.list_documents(ORDERS_COL):
            if order.get("razorpay_order_id") == razorpay_order_id:
                return order
        return None

    def verify_payment_and_activate(self, user_id: str, req: PaymentVerifyRequest) -> Dict[str, Any]:
        order = firebase_service.get_document(ORDERS_COL, req.order_id)
        if not order or order.get("user_id") != user_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment order not found.")

        tx_status = req.payment_status.strip().lower()
        existing_tx = firebase_service.get_document(PAYMENTS_COL, req.transaction_id)
        if existing_tx and existing_tx.get("payment_status") == "paid" and tx_status == "paid":
            existing_sub = next(
                (
                    s
                    for s in firebase_service.list_documents(SUBS_COL)
                    if s.get("payment_transaction_id") == req.transaction_id
                ),
                None,
            )
            if existing_sub:
                return {
                    "payment": PaymentTransactionRecord(**existing_tx),
                    "subscription": UserSubscriptionRecord(**existing_sub),
                }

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
            "razorpay_order_id": order.get("razorpay_order_id"),
            "razorpay_payment_id": req.transaction_id if str(req.transaction_id).startswith("pay_") else None,
            "created_at": _now_iso(),
        }
        firebase_service.set_document(PAYMENTS_COL, req.transaction_id, tx_doc)

        if tx_status != "paid":
            order["status"] = tx_status
            firebase_service.set_document(ORDERS_COL, req.order_id, order)
            self._notify(user_id, f"Payment {tx_status} for order {req.order_id}. Subscription was not activated.")
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Payment status is '{tx_status}'. Subscriptions are activated only after confirmed payment.",
            )

        plan = self.get_plan(PlanCode(order["plan_code"]))
        # Check if user had a prior paid subscription (for renewal notification)
        prior_paid = any(
            s.get("user_id") == user_id and s.get("plan_code") != PlanCode.FREE_TRIAL.value
            for s in firebase_service.list_documents(SUBS_COL)
        )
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
            "razorpay_order_id": order.get("razorpay_order_id"),
            "razorpay_payment_id": req.transaction_id if str(req.transaction_id).startswith("pay_") else None,
        }
        firebase_service.set_document(SUBS_COL, sub_id, sub_doc)
        order["status"] = "paid"
        firebase_service.set_document(ORDERS_COL, req.order_id, order)
        self._notify(user_id, f"Payment confirmed (₹{order['amount_inr']}). Receipt: {receipt_num}")
        if prior_paid:
            self._notify(user_id, f"{plan.name} subscription renewed! Valid until {expires.date().isoformat()}.")
        else:
            self._notify(user_id, f"{plan.name} subscription activated! Valid until {expires.date().isoformat()}.")
        return {"payment": PaymentTransactionRecord(**tx_doc), "subscription": UserSubscriptionRecord(**sub_doc)}

    def get_payment_receipt(self, user_id: str, transaction_id: str, is_admin: bool = False) -> Dict[str, Any]:
        tx = firebase_service.get_document(PAYMENTS_COL, transaction_id)
        if not tx:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment transaction not found.")
        if not is_admin and tx.get("user_id") != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this receipt.")
        kyc = firebase_service.get_document(KYC_COL, tx["user_id"]) or {}
        plan = self.get_plan(PlanCode(tx["plan_code"]))
        return {
            **tx,
            "plan_name": plan.name,
            "validity_days": plan.validity_days,
            "daily_download_limit": plan.daily_download_limit,
            "customer_name": kyc.get("full_name", tx["user_id"]),
            "customer_email": kyc.get("email", ""),
            "customer_mobile": kyc.get("mobile_number", ""),
        }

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
                remaining_secs = (exp - now).total_seconds()
                today_ist = _ist_date_str(now)
                if 0 < remaining_secs <= 3 * 86400 and s.get("expiry_reminder_sent_date") != today_ist:
                    days_left = max(1, int((remaining_secs + 86399) // 86400))
                    s["expiry_reminder_sent_date"] = today_ist
                    firebase_service.set_document(SUBS_COL, s["subscription_id"], s)
                    self._notify(
                        user_id,
                        f"Expiry reminder: Your {s.get('plan_name')} subscription expires in {days_left} day(s).",
                    )
                return UserSubscriptionRecord(**s)
        return None

    # ------------------------------------------------------------------
    # Centralized IST Daily Download Quota (Atomic / Thread-Safe)
    # ------------------------------------------------------------------
    def _get_or_init_quota_doc(self, user_id: str, ist_date: str) -> Dict[str, Any]:
        quota_key = f"{user_id}:{ist_date}"
        return firebase_service.get_document(QUOTAS_COL, quota_key) or {
            "quota_key": quota_key,
            "user_id": user_id,
            "ist_date": ist_date,
            "downloads_used": 0,
            "reserved_ids": [],
            "committed_ids": [],
            "resource_ids": [],
        }

    def reserve_download_quota(self, user_id: str, resource_id: str, download_id: str) -> Dict[str, Any]:
        """Atomically verify KYC, active subscription, and reserve a daily slot for an in-flight download."""
        if self._is_admin_uid(user_id):
            return {
                "reserved": True,
                "plan_code": "admin_unlimited",
                "daily_limit": 999999,
                "downloads_used_today": 0,
                "in_flight_reserved": 0,
                "remaining_today": 999999,
                "ist_date": _ist_date_str(),
                "next_reset_at_ist": _next_reset_ist_iso(),
            }
        with _QUOTA_LOCK:
            self._require_approved_kyc(user_id)
            sub = self.get_active_subscription(user_id)
            if not sub:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="No active subscription or free trial. Activate a plan to download resources.",
                )
            ist_date = _ist_date_str()
            qdoc = self._get_or_init_quota_doc(user_id, ist_date)
            used = int(qdoc.get("downloads_used", 0))
            reserved = list(qdoc.get("reserved_ids", []))
            if download_id not in reserved:
                if used + len(reserved) >= sub.daily_download_limit:
                    self._notify(user_id, f"Daily download limit ({sub.daily_download_limit}) reached for {ist_date} IST.")
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail="You have reached your daily download limit. Your download access will reset at 12:00 AM IST.",
                    )
                reserved.append(download_id)
                qdoc["reserved_ids"] = reserved
                qdoc["updated_at"] = _now_iso()
                firebase_service.set_document(QUOTAS_COL, qdoc["quota_key"], qdoc)
            return {
                "reserved": True,
                "plan_code": sub.plan_code.value,
                "daily_limit": sub.daily_download_limit,
                "downloads_used_today": used,
                "in_flight_reserved": len(reserved),
                "remaining_today": max(0, sub.daily_download_limit - used - len(reserved)),
                "ist_date": ist_date,
                "next_reset_at_ist": _next_reset_ist_iso(),
            }

    def commit_download_quota(self, user_id: str, download_id: str, resource_id: str) -> Optional[Dict[str, Any]]:
        """Convert a reserved download slot into a consumed download when transfer succeeds (idempotent)."""
        with _QUOTA_LOCK:
            ist_date = _ist_date_str()
            qdoc = self._get_or_init_quota_doc(user_id, ist_date)
            committed = list(qdoc.get("committed_ids", []))
            if download_id in committed:
                return None
            reserved = [rid for rid in qdoc.get("reserved_ids", []) if rid != download_id]
            used = int(qdoc.get("downloads_used", 0)) + 1
            committed.append(download_id)
            qdoc["reserved_ids"] = reserved
            qdoc["committed_ids"] = committed
            qdoc["downloads_used"] = used
            qdoc["resource_ids"] = [*qdoc.get("resource_ids", []), resource_id]
            qdoc["updated_at"] = _now_iso()
            firebase_service.set_document(QUOTAS_COL, qdoc["quota_key"], qdoc)

            sub = self.get_active_subscription(user_id)
            if sub and used >= sub.daily_download_limit:
                self._notify(user_id, f"Daily download limit ({sub.daily_download_limit}) reached for {ist_date} IST.")
            return {
                "downloads_used_today": used,
                "ist_date": ist_date,
            }

    def release_download_reservation(self, user_id: str, download_id: str) -> None:
        """Release a reserved slot if a download fails or is cancelled so it does not consume quota."""
        with _QUOTA_LOCK:
            ist_date = _ist_date_str()
            quota_key = f"{user_id}:{ist_date}"
            qdoc = firebase_service.get_document(QUOTAS_COL, quota_key)
            if not qdoc:
                return
            reserved = list(qdoc.get("reserved_ids", []))
            if download_id in reserved:
                qdoc["reserved_ids"] = [rid for rid in reserved if rid != download_id]
                qdoc["updated_at"] = _now_iso()
                firebase_service.set_document(QUOTAS_COL, quota_key, qdoc)

    def check_and_consume_download_quota(self, user_id: str, resource_id: str) -> Dict[str, Any]:
        if self._is_admin_uid(user_id):
            return {
                "allowed": True,
                "plan_code": "admin_unlimited",
                "daily_limit": 999999,
                "downloads_used_today": 0,
                "remaining_today": 999999,
                "ist_date": _ist_date_str(),
                "next_reset_at_ist": _next_reset_ist_iso(),
            }
        with _QUOTA_LOCK:
            self._require_approved_kyc(user_id)
            sub = self.get_active_subscription(user_id)
            if not sub:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="No active subscription or free trial. Activate a plan to download resources.",
                )

            ist_date = _ist_date_str()
            qdoc = self._get_or_init_quota_doc(user_id, ist_date)
            used = int(qdoc.get("downloads_used", 0))
            reserved = list(qdoc.get("reserved_ids", []))
            if used + len(reserved) >= sub.daily_download_limit:
                self._notify(user_id, f"Daily download limit ({sub.daily_download_limit}) reached for {ist_date} IST.")
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="You have reached your daily download limit. Your download access will reset at 12:00 AM IST.",
                )

            qdoc["downloads_used"] = used + 1
            qdoc["resource_ids"] = [*qdoc.get("resource_ids", []), resource_id]
            qdoc["updated_at"] = _now_iso()
            firebase_service.set_document(QUOTAS_COL, qdoc["quota_key"], qdoc)
            return {
                "allowed": True,
                "plan_code": sub.plan_code.value,
                "daily_limit": sub.daily_download_limit,
                "downloads_used_today": qdoc["downloads_used"],
                "remaining_today": max(0, sub.daily_download_limit - qdoc["downloads_used"] - len(reserved)),
                "ist_date": ist_date,
                "next_reset_at_ist": _next_reset_ist_iso(),
            }

    def get_user_dashboard(self, user_id: str) -> UserDashboardSummary:
        is_admin = self._is_admin_uid(user_id)
        if not is_admin:
            self._ensure_free_trial_on_approval(user_id)
        kyc = self.get_kyc(user_id)
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {}
        sub = self.get_active_subscription(user_id)
        ist_date = _ist_date_str()
        qdoc = firebase_service.get_document(QUOTAS_COL, f"{user_id}:{ist_date}") or {}
        used = int(qdoc.get("downloads_used") or 0)
        limit = 999999 if is_admin else (sub.daily_download_limit if sub else 0)
        free_trial_used = any(
            s.get("user_id") == user_id and s.get("plan_code") == PlanCode.FREE_TRIAL.value
            for s in firebase_service.list_documents(SUBS_COL)
        )
        payments: List[PaymentTransactionRecord] = []
        for p in firebase_service.list_documents(PAYMENTS_COL):
            if p.get("user_id") != user_id:
                continue
            try:
                payments.append(PaymentTransactionRecord(**p))
            except Exception:
                continue
        payments.sort(key=lambda p: str(p.created_at or ""), reverse=True)
        notifs = [n for n in firebase_service.list_documents(NOTIFS_COL) if n.get("user_id") == user_id]
        notifs.sort(key=lambda n: str(n.get("created_at", "")), reverse=True)

        dl_history = self.get_user_download_history(user_id)[:30]
        uploaded_files = [
            f
            for f in firebase_service.list_documents("resource_files")
            if f.get("uploaded_by") == user_id
        ]
        uploaded_files.sort(key=lambda f: str(f.get("created_at", "")), reverse=True)

        return UserDashboardSummary(
            user_id=user_id,
            kyc_status=KycStatus.APPROVED if is_admin else (kyc.status if kyc else KycStatus.NOT_SUBMITTED),
            kyc_profile=kyc,
            masked_aadhaar=kyc.aadhaar_masked if kyc else None,
            masked_pan=kyc.pan_masked if kyc else None,
            account_status=str(user_doc.get("account_status") or "active"),
            full_name=(kyc.full_name if kyc else "") or str(user_doc.get("full_name") or ""),
            email=(kyc.email if kyc else "") or str(user_doc.get("email") or ""),
            mobile_number=kyc.mobile_number if kyc else "",
            free_trial_used=free_trial_used,
            subscription=sub,
            daily_limit=limit,
            downloads_used_today=used,
            remaining_today=999999 if is_admin else max(0, limit - used),
            ist_date=ist_date,
            next_reset_at_ist=_next_reset_ist_iso(),
            payments=payments[:20],
            notifications=notifs[:20],
            download_history=dl_history,
            uploaded_files=uploaded_files[:20],
        )

    def get_user_download_history(self, user_id: str) -> List[Dict[str, Any]]:
        reqs = [
            r
            for r in firebase_service.list_documents(DOWNLOAD_REQUESTS_COL)
            if r.get("user_id") == user_id
        ]
        recs = [
            r
            for r in firebase_service.list_documents(DOWNLOADS_COL)
            if r.get("user_id") == user_id
        ]
        combined: List[Dict[str, Any]] = []
        for r in reqs:
            combined.append(
                {
                    "download_id": r.get("download_id"),
                    "resource_id": r.get("resource_id"),
                    "resource_title": r.get("resource_title"),
                    "file_name": r.get("file_name"),
                    "file_format": r.get("file_format"),
                    "status": r.get("status"),
                    "timestamp": r.get("completed_at") or r.get("requested_at") or r.get("created_at"),
                }
            )
        for r in recs:
            combined.append(
                {
                    "download_id": r.get("download_id"),
                    "resource_id": r.get("resource_id"),
                    "resource_title": r.get("resource_id"),
                    "file_name": r.get("file_format"),
                    "file_format": r.get("file_format"),
                    "status": r.get("download_status"),
                    "timestamp": r.get("timestamp"),
                }
            )
        combined.sort(key=lambda x: str(x.get("timestamp", "")), reverse=True)
        return combined

    # ------------------------------------------------------------------
    # Admin Subscription Management & Export
    # ------------------------------------------------------------------
    def admin_list_subscriptions(self, q: Optional[str] = None) -> List[Dict[str, Any]]:
        subs = firebase_service.list_documents(SUBS_COL)
        kycs = {k["user_id"]: k for k in firebase_service.list_documents(KYC_COL) if k.get("user_id")}
        ist_date = _ist_date_str()
        now_utc = _now_utc()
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
            effective_status = str(s.get("status", "active"))
            exp_raw = s.get("expires_at")
            if effective_status == "active" and exp_raw:
                try:
                    exp_dt = datetime.fromisoformat(str(exp_raw))
                    if exp_dt.tzinfo is None:
                        exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                    if exp_dt < now_utc:
                        effective_status = "expired"
                except Exception:
                    pass
            qdoc = firebase_service.get_document(QUOTAS_COL, f"{uid}:{ist_date}") or {}
            out.append(
                {
                    **s,
                    "status": effective_status,
                    "full_name": k.get("full_name"),
                    "email": k.get("email"),
                    "mobile_number": k.get("mobile_number"),
                    "kyc_status": _normalize_kyc_status(k.get("status")) if k else "not_submitted",
                    "downloads_used_today": int(qdoc.get("downloads_used", 0)),
                }
            )
        out.sort(key=lambda item: str(item.get("started_at", "")), reverse=True)
        return out

    def admin_manual_activate_or_suspend(
        self,
        user_id: str,
        action: str,
        plan_code: PlanCode,
        admin_uid: str,
        reason: str,
        extend_days: int = 30,
    ) -> UserSubscriptionRecord:
        act = action.strip().lower()
        now = _now_utc()
        now_iso = now.isoformat()
        user_subs = [s for s in firebase_service.list_documents(SUBS_COL) if s.get("user_id") == user_id]
        user_subs.sort(key=lambda s: str(s.get("started_at", "")), reverse=True)
        latest_sub = user_subs[0] if user_subs else None

        if act in ("suspend", "cancel", "reactivate"):
            if not latest_sub:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No subscription found for this customer.")
            prev_status = str(latest_sub.get("status", ""))
            new_status = "suspended" if act == "suspend" else "cancelled" if act == "cancel" else "active"
            latest_sub["status"] = new_status
            latest_sub["admin_adjusted"] = True
            latest_sub["adjustment_reason"] = reason
            latest_sub["adjusted_by"] = admin_uid
            latest_sub["adjusted_at"] = now_iso
            firebase_service.set_document(SUBS_COL, str(latest_sub["subscription_id"]), latest_sub)
            self._audit(admin_uid, f"subscription_{act}", user_id, reason)
            self._record_admin_activity(
                actor_uid=admin_uid,
                action=f"subscription_{act}",
                customer_id=user_id,
                affected_record="user_subscription",
                previous_value=prev_status,
                updated_value=new_status,
                reason=reason,
                related_id=str(latest_sub.get("subscription_id", "")),
            )
            return UserSubscriptionRecord(**latest_sub)

        if act == "extend":
            if not latest_sub:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No subscription found to extend.")
            prev_exp = str(latest_sub.get("expires_at", now_iso))
            try:
                base_dt = max(now, datetime.fromisoformat(prev_exp))
            except Exception:
                base_dt = now
            new_exp = (base_dt + timedelta(days=max(1, extend_days))).isoformat()
            latest_sub["expires_at"] = new_exp
            latest_sub["status"] = "active"
            latest_sub["admin_adjusted"] = True
            latest_sub["adjustment_reason"] = reason
            latest_sub["adjusted_by"] = admin_uid
            latest_sub["adjusted_at"] = now_iso
            firebase_service.set_document(SUBS_COL, str(latest_sub["subscription_id"]), latest_sub)
            self._audit(admin_uid, "subscription_extended", user_id, f"+{extend_days}d: {reason}")
            self._record_admin_activity(
                actor_uid=admin_uid,
                action="subscription_extended",
                customer_id=user_id,
                affected_record="user_subscription",
                previous_value=prev_exp,
                updated_value=new_exp,
                reason=reason,
                related_id=str(latest_sub.get("subscription_id", "")),
            )
            return UserSubscriptionRecord(**latest_sub)

        if act == "change_plan":
            plan = self.get_plan(plan_code)
            if latest_sub and latest_sub.get("status") in ("active", "suspended"):
                prev_plan = str(latest_sub.get("plan_code", ""))
                latest_sub["plan_code"] = plan.plan_code.value
                latest_sub["plan_name"] = plan.name
                latest_sub["price_inr"] = plan.price_inr
                latest_sub["daily_download_limit"] = plan.daily_download_limit
                latest_sub["status"] = "active"
                latest_sub["admin_adjusted"] = True
                latest_sub["adjustment_reason"] = reason
                latest_sub["adjusted_by"] = admin_uid
                latest_sub["adjusted_at"] = now_iso
                firebase_service.set_document(SUBS_COL, str(latest_sub["subscription_id"]), latest_sub)
                self._audit(admin_uid, "subscription_plan_changed", user_id, f"{prev_plan} -> {plan.plan_code.value}: {reason}")
                self._record_admin_activity(
                    actor_uid=admin_uid,
                    action="subscription_plan_changed",
                    customer_id=user_id,
                    affected_record="user_subscription",
                    previous_value=prev_plan,
                    updated_value=plan.plan_code.value,
                    reason=reason,
                    related_id=str(latest_sub.get("subscription_id", "")),
                )
                return UserSubscriptionRecord(**latest_sub)

        plan = self.get_plan(plan_code)
        sub_id = f"sub_{uuid4().hex[:12]}"
        doc = {
            "subscription_id": sub_id,
            "user_id": user_id,
            "plan_code": plan.plan_code.value,
            "plan_name": plan.name,
            "price_inr": plan.price_inr,
            "daily_download_limit": plan.daily_download_limit,
            "status": "active",
            "started_at": now_iso,
            "expires_at": (now + timedelta(days=plan.validity_days)).isoformat(),
            "activated_by": f"admin:{admin_uid}",
            "payment_transaction_id": None,
            "admin_adjusted": True,
            "adjustment_reason": reason,
            "adjusted_by": admin_uid,
            "adjusted_at": now_iso,
        }
        firebase_service.set_document(SUBS_COL, sub_id, doc)
        self._audit(admin_uid, "subscription_manual_activated", user_id, f"{plan.plan_code.value}: {reason}")
        self._record_admin_activity(
            actor_uid=admin_uid,
            action="subscription_manual_activated",
            customer_id=user_id,
            affected_record="user_subscription",
            previous_value=latest_sub.get("plan_code") if latest_sub else None,
            updated_value=plan.plan_code.value,
            reason=reason,
            related_id=sub_id,
        )
        return UserSubscriptionRecord(**doc)

    def admin_get_customer_full_profile(self, user_id: str) -> Dict[str, Any]:
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {"uid": user_id}
        kyc_doc = firebase_service.get_document(KYC_COL, user_id)
        kyc_rec = self._to_kyc_record(kyc_doc).model_dump(mode="json") if kyc_doc else None
        docs = self.get_kyc_documents_admin(user_id)
        subs = [s for s in firebase_service.list_documents(SUBS_COL) if s.get("user_id") == user_id]
        subs.sort(key=lambda s: str(s.get("started_at", "")), reverse=True)
        payments = [p for p in firebase_service.list_documents(PAYMENTS_COL) if p.get("user_id") == user_id]
        payments.sort(key=lambda p: str(p.get("created_at", "")), reverse=True)
        downloads = self.get_user_download_history(user_id)
        verif_history = self.admin_get_kyc_history(user_id)
        activity_history = [
            a for a in self.admin_list_activity_history(limit=200) if a.get("customer_id") == user_id
        ]
        return {
            "user_id": user_id,
            "user": user_doc,
            "kyc": kyc_rec,
            "documents": docs,
            "subscriptions": subs,
            "payments": payments,
            "downloads": downloads,
            "verification_history": verif_history,
            "activity_history": activity_history,
        }

    def admin_list_customers(self, q: Optional[str] = None) -> List[Dict[str, Any]]:
        users = {u["uid"]: u for u in firebase_service.list_documents(USERS_COL) if u.get("uid")}
        kycs = {k["user_id"]: k for k in firebase_service.list_documents(KYC_COL) if k.get("user_id")}
        all_subs = firebase_service.list_documents(SUBS_COL)
        all_uids = set(users.keys()) | set(kycs.keys()) | {s.get("user_id") for s in all_subs if s.get("user_id")}
        ist_date = _ist_date_str()
        out: List[Dict[str, Any]] = []
        for uid in all_uids:
            u = users.get(uid, {})
            k = kycs.get(uid, {})
            full_name = k.get("full_name") or u.get("full_name") or uid
            email = k.get("email") or u.get("email") or ""
            mobile = k.get("mobile_number") or ""
            if q and q.strip():
                term = q.strip().lower()
                if (
                    term not in str(full_name).lower()
                    and term not in str(email).lower()
                    and term not in str(mobile).lower()
                    and term not in uid.lower()
                ):
                    continue
            user_subs = [s for s in all_subs if s.get("user_id") == uid]
            user_subs.sort(key=lambda s: str(s.get("started_at", "")), reverse=True)
            latest_sub = user_subs[0] if user_subs else None
            qdoc = firebase_service.get_document(QUOTAS_COL, f"{uid}:{ist_date}") or {}
            out.append(
                {
                    "user_id": uid,
                    "full_name": full_name,
                    "email": email,
                    "mobile_number": mobile,
                    "role": u.get("role", "public_user"),
                    "email_verified": bool(k.get("email_verified") or u.get("email_verified", False)),
                    "auth_provider": u.get("auth_provider", "password"),
                    "created_at": u.get("created_at") or k.get("submitted_at"),
                    "last_login": u.get("last_login"),
                    "kyc_status": k.get("status", KycStatus.NOT_SUBMITTED.value),
                    "account_status": u.get("account_status", "active"),
                    "masked_aadhaar": k.get("aadhaar_masked"),
                    "masked_pan": k.get("pan_masked"),
                    "aadhaar_front_uploaded": bool(k.get("aadhaar_front_uploaded", False)),
                    "aadhaar_back_uploaded": bool(k.get("aadhaar_back_uploaded", False)),
                    "e_aadhaar_uploaded": bool(k.get("e_aadhaar_uploaded", False)),
                    "pan_card_uploaded": bool(k.get("pan_card_uploaded", False)),
                    "e_pan_uploaded": bool(k.get("e_pan_uploaded", False)),
                    "aadhaar_verification_result": k.get("aadhaar_verification_result"),
                    "pan_verification_result": k.get("pan_verification_result"),
                    "plan_code": latest_sub.get("plan_code") if latest_sub else None,
                    "plan_name": latest_sub.get("plan_name") if latest_sub else "None",
                    "subscription_status": latest_sub.get("status") if latest_sub else "none",
                    "daily_download_limit": latest_sub.get("daily_download_limit", 0) if latest_sub else 0,
                    "downloads_used_today": int(qdoc.get("downloads_used", 0)),
                    "expires_at": latest_sub.get("expires_at") if latest_sub else None,
                }
            )
        out.sort(key=lambda item: str(item.get("full_name", "")).lower())
        return out

    def admin_list_duplicate_alerts(self) -> List[Dict[str, Any]]:
        alerts = firebase_service.list_documents(DUPLICATE_CHECKS_COL)
        alerts.sort(key=lambda a: str(a.get("detected_at", "")), reverse=True)
        return alerts

    def admin_get_kyc_history(self, user_id: str) -> List[Dict[str, Any]]:
        logs = [
            l for l in firebase_service.list_documents(ADMIN_VERIF_LOGS_COL)
            if l.get("user_id") == user_id
        ]
        logs.sort(key=lambda l: str(l.get("timestamp", "")), reverse=True)
        return logs

    def admin_list_verification_logs(self) -> List[Dict[str, Any]]:
        logs = firebase_service.list_documents(ADMIN_VERIF_LOGS_COL)
        logs.sort(key=lambda l: str(l.get("timestamp", "")), reverse=True)
        return logs

    def admin_issue_refund(
        self,
        transaction_id: str,
        reason: str,
        admin_uid: str,
        amount_inr: Optional[int] = None,
        razorpay_client: Any = None,
    ) -> Dict[str, Any]:
        tx = firebase_service.get_document(PAYMENTS_COL, transaction_id)
        if not tx:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment transaction not found.")
        if tx.get("payment_status") != "paid":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Only paid transactions can be refunded (current status: {tx.get('payment_status')}).",
            )
        refund_amount_inr = amount_inr if amount_inr is not None else int(tx.get("amount_inr", 0))
        if refund_amount_inr <= 0 or refund_amount_inr > int(tx.get("amount_inr", 0)):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid refund amount.")

        rzp_payment_id = tx.get("razorpay_payment_id") or (
            transaction_id if str(transaction_id).startswith("pay_") else None
        )
        refund_id = f"rfnd_{uuid4().hex[:12]}"
        if razorpay_client is not None and rzp_payment_id:
            try:
                rzp_refund = razorpay_client.payment.refund(
                    rzp_payment_id,
                    {"amount": refund_amount_inr * 100, "notes": {"reason": reason, "admin_uid": admin_uid}},
                )
                refund_id = rzp_refund.get("id", refund_id)
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Razorpay refund failed: {exc}",
                )

        now = _now_iso()
        tx["payment_status"] = "refunded"
        tx["refund_id"] = refund_id
        tx["refund_reason"] = reason
        tx["refunded_at"] = now
        firebase_service.set_document(PAYMENTS_COL, transaction_id, tx)

        for s in firebase_service.list_documents(SUBS_COL):
            if s.get("payment_transaction_id") == transaction_id and s.get("status") == "active":
                s["status"] = "refunded"
                firebase_service.set_document(SUBS_COL, s["subscription_id"], s)

        uid = tx["user_id"]
        self._audit(admin_uid, "payment_refunded", uid, f"tx={transaction_id} refund={refund_id} amount={refund_amount_inr} reason={reason}")
        self._notify(uid, f"Refund of ₹{refund_amount_inr} processed for transaction {transaction_id}.")
        return {"transaction": PaymentTransactionRecord(**tx), "refund_id": refund_id, "refund_amount_inr": refund_amount_inr}

    def handle_razorpay_webhook(self, event_id: str, event_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Idempotently process Razorpay webhook events (payment.captured, order.paid, payment.failed, refund.processed)."""
        if event_id:
            existing_evt = firebase_service.get_document(WEBHOOK_EVENTS_COL, event_id)
            if existing_evt:
                return {"status": "duplicate_ignored", "event_id": event_id, "event": event_type}

        payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {}) or {}
        order_entity = payload.get("payload", {}).get("order", {}).get("entity", {}) or {}
        refund_entity = payload.get("payload", {}).get("refund", {}).get("entity", {}) or {}

        rzp_order_id = payment_entity.get("order_id") or order_entity.get("id") or ""
        rzp_payment_id = payment_entity.get("id") or refund_entity.get("payment_id") or ""

        order = self.find_order_by_razorpay_order_id(rzp_order_id) if rzp_order_id else None
        result: Dict[str, Any] = {"status": "processed", "event": event_type}

        if event_type in ("payment.captured", "order.paid") and order and rzp_payment_id:
            activated = self.verify_payment_and_activate(
                order["user_id"],
                PaymentVerifyRequest(
                    order_id=order["order_id"],
                    transaction_id=rzp_payment_id,
                    payment_status="paid",
                ),
            )
            result["subscription_id"] = activated["subscription"].subscription_id
            result["transaction_id"] = activated["payment"].transaction_id
        elif event_type == "payment.failed" and order and rzp_payment_id:
            tx_doc = {
                "transaction_id": rzp_payment_id,
                "order_id": order["order_id"],
                "user_id": order["user_id"],
                "plan_code": order["plan_code"],
                "amount_inr": order["amount_inr"],
                "payment_method": order.get("payment_method", PaymentMethod.UPI.value),
                "payment_status": "failed",
                "receipt_number": None,
                "razorpay_order_id": rzp_order_id,
                "razorpay_payment_id": rzp_payment_id,
                "created_at": _now_iso(),
            }
            firebase_service.set_document(PAYMENTS_COL, rzp_payment_id, tx_doc)
            order["status"] = "failed"
            firebase_service.set_document(ORDERS_COL, order["order_id"], order)
            self._notify(order["user_id"], f"Payment failed for order {order['order_id']}. Subscription was not activated.")
            result["transaction_id"] = rzp_payment_id
        elif event_type in ("refund.processed", "payment.refunded") and rzp_payment_id:
            tx = firebase_service.get_document(PAYMENTS_COL, rzp_payment_id)
            if tx and tx.get("payment_status") != "refunded":
                tx["payment_status"] = "refunded"
                tx["refund_id"] = refund_entity.get("id") or f"rfnd_{uuid4().hex[:10]}"
                tx["refund_reason"] = "Razorpay webhook refund"
                tx["refunded_at"] = _now_iso()
                firebase_service.set_document(PAYMENTS_COL, rzp_payment_id, tx)
                for s in firebase_service.list_documents(SUBS_COL):
                    if s.get("payment_transaction_id") == rzp_payment_id and s.get("status") == "active":
                        s["status"] = "refunded"
                        firebase_service.set_document(SUBS_COL, s["subscription_id"], s)
                self._notify(tx["user_id"], f"Refund processed for payment {rzp_payment_id}.")
                result["refund_id"] = tx["refund_id"]

        if event_id:
            firebase_service.set_document(
                WEBHOOK_EVENTS_COL,
                event_id,
                {"event_id": event_id, "event": event_type, "processed_at": _now_iso()},
            )
        return result

    def admin_list_payments(self, q: Optional[str] = None) -> List[Dict[str, Any]]:
        payments = firebase_service.list_documents(PAYMENTS_COL)
        kycs = {k["user_id"]: k for k in firebase_service.list_documents(KYC_COL) if k.get("user_id")}
        out: List[Dict[str, Any]] = []
        for p in payments:
            uid = p.get("user_id", "")
            k = kycs.get(uid, {})
            if q and q.strip():
                term = q.strip().lower()
                if (
                    term not in str(k.get("full_name", "")).lower()
                    and term not in str(k.get("email", "")).lower()
                    and term not in str(p.get("transaction_id", "")).lower()
                    and term not in uid.lower()
                ):
                    continue
            out.append({**p, "customer_name": k.get("full_name", uid), "customer_email": k.get("email", "")})
        out.sort(key=lambda x: str(x.get("created_at", "")), reverse=True)
        return out

    def export_subscriptions_xlsx(self) -> bytes:
        """Build a genuine multi-sheet OOXML .xlsx workbook (Subscriptions + Payments) without external deps."""
        sub_rows = self.admin_list_subscriptions()
        pay_rows = self.admin_list_payments()

        def _col_letter(idx: int) -> str:
            res = ""
            n = idx + 1
            while n > 0:
                n, rem = divmod(n - 1, 26)
                res = chr(65 + rem) + res
            return res

        def _sheet_xml(headers: List[str], rows: List[List[Any]]) -> str:
            lines = [
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>',
            ]
            all_rows = [headers, *rows]
            for r_idx, row in enumerate(all_rows, start=1):
                cells = []
                for c_idx, val in enumerate(row):
                    ref = f"{_col_letter(c_idx)}{r_idx}"
                    text = xml_escape("" if val is None else str(val))
                    cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{text}</t></is></c>')
                lines.append(f'<row r="{r_idx}">{"".join(cells)}</row>')
            lines.append("</sheetData></worksheet>")
            return "".join(lines)

        sub_headers = [
            "Subscription ID", "User ID", "Full Name", "Email", "Mobile",
            "KYC Status", "Plan", "Status", "Daily Limit", "Used Today", "Started At", "Expires At",
        ]
        sub_data = [
            [
                r.get("subscription_id"), r.get("user_id"), r.get("full_name"), r.get("email"),
                r.get("mobile_number"), r.get("kyc_status"), r.get("plan_code"), r.get("status"),
                r.get("daily_download_limit"), r.get("downloads_used_today"), r.get("started_at"), r.get("expires_at"),
            ]
            for r in sub_rows
        ]

        pay_headers = [
            "Transaction ID", "Order ID", "User ID", "Customer Name", "Email",
            "Plan", "Amount (INR)", "Method", "Status", "Receipt Number", "Created At",
        ]
        pay_data = [
            [
                p.get("transaction_id"), p.get("order_id"), p.get("user_id"), p.get("customer_name"),
                p.get("customer_email"), p.get("plan_code"), p.get("amount_inr"), p.get("payment_method"),
                p.get("payment_status"), p.get("receipt_number"), p.get("created_at"),
            ]
            for p in pay_rows
        ]

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr(
                "[Content_Types].xml",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                '<Default Extension="xml" ContentType="application/xml"/>'
                '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                "</Types>",
            )
            zf.writestr(
                "_rels/.rels",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                "</Relationships>",
            )
            zf.writestr(
                "xl/workbook.xml",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets>'
                '<sheet name="Subscriptions" sheetId="1" r:id="rId1"/>'
                '<sheet name="Payments" sheetId="2" r:id="rId2"/>'
                "</sheets></workbook>",
            )
            zf.writestr(
                "xl/_rels/workbook.xml.rels",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
                "</Relationships>",
            )
            zf.writestr("xl/worksheets/sheet1.xml", _sheet_xml(sub_headers, sub_data))
            zf.writestr("xl/worksheets/sheet2.xml", _sheet_xml(pay_headers, pay_data))
        return buf.getvalue()

    def sanitize_kyc_for_customer(self, rec: Optional[KycProfileRecord]) -> Optional[KycProfileRecord]:
        if rec is None:
            return None
        return self._to_kyc_record(rec.model_dump(mode="json"), include_internal_ai=False)

    def _to_kyc_record(self, doc: Dict[str, Any], include_internal_ai: bool = True) -> KycProfileRecord:
        internal_ai_fields = {
            "risk_score",
            "risk_level",
            "ocr_status",
            "authenticity_status",
            "aadhaar_verification_result",
            "pan_verification_result",
            "aadhaar_official_status",
            "pan_official_status",
            "duplicate_alert",
            "risk_indicators",
            "ai_explanation",
            "decision_reasons",
            "cross_document_match",
            "document_reports",
            "evaluated_at",
        }
        excluded = {"aadhaar_fingerprint", "pan_fingerprint"}
        if not include_internal_ai:
            excluded |= internal_ai_fields
        cleaned = {k: v for k, v in doc.items() if k not in excluded}
        uid = str(cleaned.get("user_id") or "")
        now = _now_iso()
        if not cleaned.get("kyc_id"):
            cleaned["kyc_id"] = f"kyc_{uid[:12]}" if uid else f"kyc_{uuid4().hex[:12]}"
        cleaned["user_id"] = uid
        if not cleaned.get("full_name"):
            user_doc = firebase_service.get_document(USERS_COL, uid) if uid else None
            cleaned["full_name"] = str((user_doc or {}).get("full_name") or (user_doc or {}).get("email") or uid or "Customer")
        cleaned["mobile_number"] = str(cleaned.get("mobile_number") or "")
        cleaned["email"] = str(cleaned.get("email") or "")
        cleaned["aadhaar_masked"] = str(cleaned.get("aadhaar_masked") or "XXXX-XXXX-XXXX")
        cleaned["pan_masked"] = str(cleaned.get("pan_masked") or "XXXXX0000X")
        cleaned["status"] = _normalize_kyc_status(cleaned.get("status"))
        cleaned["submitted_at"] = str(cleaned.get("submitted_at") or cleaned.get("created_at") or cleaned.get("updated_at") or now)
        cleaned["updated_at"] = str(cleaned.get("updated_at") or cleaned["submitted_at"])

        for bool_field, default_val in (
            ("mobile_verified", False),
            ("email_verified", False),
            ("aadhaar_front_uploaded", False),
            ("aadhaar_back_uploaded", False),
            ("pan_card_uploaded", False),
            ("photo_uploaded", False),
            ("e_aadhaar_uploaded", False),
            ("e_pan_uploaded", False),
            ("consent_accepted", True),
            ("third_party_ai_consent", False),
            ("duplicate_alert", False),
        ):
            if cleaned.get(bool_field) is None:
                cleaned[bool_field] = default_val

        for str_field, default_val in (
            ("risk_level", "low"),
            ("ocr_status", "pending"),
            ("authenticity_status", "pending"),
            ("aadhaar_official_status", "not_checked"),
            ("pan_official_status", "not_checked"),
        ):
            if not cleaned.get(str_field):
                cleaned[str_field] = default_val

        if cleaned.get("risk_score") is None:
            cleaned["risk_score"] = 0.0
        if not isinstance(cleaned.get("risk_indicators"), list):
            cleaned["risk_indicators"] = []
        if not isinstance(cleaned.get("decision_reasons"), list):
            cleaned["decision_reasons"] = []

        if include_internal_ai and isinstance(cleaned.get("document_reports"), dict):
            safe_reports: Dict[str, Any] = {}
            for rkey, rval in cleaned["document_reports"].items():
                if isinstance(rval, dict):
                    try:
                        safe_reports[str(rkey)] = DocumentForensicsReport(**rval).model_dump(mode="json")
                    except Exception:
                        continue
            cleaned["document_reports"] = safe_reports
        elif cleaned.get("document_reports") is None:
            cleaned["document_reports"] = {}

        if include_internal_ai and cleaned.get("cross_document_match") is not None:
            try:
                from app.models.subscription import CrossDocumentMatchResult
                CrossDocumentMatchResult(**cleaned["cross_document_match"])
            except Exception:
                cleaned["cross_document_match"] = None

        return KycProfileRecord(**cleaned)

    def _upsert_admin_kyc_notification(self, kyc_doc: Dict[str, Any]) -> None:
        user_id = str(kyc_doc.get("user_id") or "")
        if not user_id:
            return
        kyc_id = str(kyc_doc.get("kyc_id") or f"kyc_{user_id[:12]}")
        now_utc = _now_utc()
        now_iso = now_utc.isoformat()
        submitted_raw = str(kyc_doc.get("updated_at") or kyc_doc.get("submitted_at") or now_iso)
        try:
            sub_dt = datetime.fromisoformat(submitted_raw)
            if sub_dt.tzinfo is None:
                sub_dt = sub_dt.replace(tzinfo=timezone.utc)
            sub_ist = sub_dt.astimezone(IST)
        except Exception:
            sub_ist = now_utc.astimezone(IST)

        existing_pending = None
        for n in firebase_service.list_documents(ADMIN_KYC_NOTIFS_COL):
            if n.get("user_id") == user_id and n.get("status") == "pending":
                existing_pending = n
                break

        nid = str(existing_pending["notification_id"]) if existing_pending else f"kycntf_{uuid4().hex[:12]}"
        payload = {
            "notification_id": nid,
            "kyc_id": kyc_id,
            "user_id": user_id,
            "customer_name": str(kyc_doc.get("full_name") or user_id),
            "email": str(kyc_doc.get("email") or ""),
            "mobile_number": str(kyc_doc.get("mobile_number") or ""),
            "kyc_status": str(kyc_doc.get("status") or KycStatus.PENDING_VERIFICATION.value),
            "submitted_at": submitted_raw,
            "submission_date": sub_ist.strftime("%Y-%m-%d"),
            "submission_time": sub_ist.strftime("%H:%M:%S IST"),
            "status": "pending",
            "title": "New KYC Verification Request",
            "message": "A customer has submitted identity documents for verification.",
            "created_at": str(existing_pending.get("created_at") if existing_pending else now_iso),
            "updated_at": now_iso,
            "completed_at": None,
            "completed_by": None,
            "action_taken": None,
        }
        firebase_service.set_document(ADMIN_KYC_NOTIFS_COL, nid, payload)
        _bump_kyc_notif_version()

    def _build_complete_kyc_notification_ops(
        self,
        *,
        user_id: str,
        action_taken: str,
        kyc_status: str,
        admin_uid: str,
        now_iso: str,
    ) -> List[tuple]:
        ops: List[tuple] = []
        for n in firebase_service.list_documents(ADMIN_KYC_NOTIFS_COL):
            if n.get("user_id") == user_id and n.get("status") == "pending":
                updated = {
                    **n,
                    "status": "completed",
                    "kyc_status": kyc_status,
                    "completed_at": now_iso,
                    "completed_by": admin_uid,
                    "action_taken": action_taken,
                    "updated_at": now_iso,
                }
                ops.append((ADMIN_KYC_NOTIFS_COL, str(n["notification_id"]), updated))
        return ops

    def list_admin_kyc_notifications(self, status_filter: str = "pending") -> List[Dict[str, Any]]:
        rows = firebase_service.list_documents(ADMIN_KYC_NOTIFS_COL)
        if status_filter.lower() == "pending":
            users_with_any_notif = {str(r.get("user_id")) for r in rows if r.get("user_id")}
            for kyc_doc in firebase_service.list_documents(KYC_COL):
                uid = str(kyc_doc.get("user_id") or "")
                if not uid or uid in users_with_any_notif:
                    continue
                norm_status = _normalize_kyc_status(kyc_doc.get("status"))
                has_docs = any(
                    bool(kyc_doc.get(flag))
                    for flag in (
                        "aadhaar_front_uploaded",
                        "aadhaar_back_uploaded",
                        "e_aadhaar_uploaded",
                        "pan_card_uploaded",
                        "e_pan_uploaded",
                    )
                )
                if norm_status in _PENDING_REVIEW_STATUSES and has_docs:
                    self._upsert_admin_kyc_notification(kyc_doc)
            rows = firebase_service.list_documents(ADMIN_KYC_NOTIFS_COL)
        if status_filter:
            rows = [r for r in rows if str(r.get("status", "pending")).lower() == status_filter.lower()]
        rows.sort(key=lambda r: str(r.get("updated_at") or r.get("created_at") or ""), reverse=True)
        return rows

    def get_kyc_notif_version(self) -> int:
        with _NOTIF_LOCK:
            return _KYC_NOTIF_VERSION

    def admin_update_customer(
        self,
        user_id: str,
        *,
        full_name: Optional[str] = None,
        email: Optional[str] = None,
        mobile_number: Optional[str] = None,
        organization: Optional[str] = None,
        designation: Optional[str] = None,
        reason: str = "Administrative profile update",
        admin_uid: str,
    ) -> Dict[str, Any]:
        now = _now_iso()
        user_doc = firebase_service.get_document(USERS_COL, user_id) or {"uid": user_id, "created_at": now}
        prev_snapshot = {
            "full_name": user_doc.get("full_name"),
            "email": user_doc.get("email"),
            "organization": user_doc.get("organization"),
            "designation": user_doc.get("designation"),
        }
        if full_name is not None:
            user_doc["full_name"] = full_name.strip()
        if email is not None:
            user_doc["email"] = email.strip().lower()
        if organization is not None:
            user_doc["organization"] = organization.strip()
        if designation is not None:
            user_doc["designation"] = designation.strip()
        user_doc["updated_at"] = now
        firebase_service.set_document(USERS_COL, user_id, user_doc)

        kyc_doc = firebase_service.get_document(KYC_COL, user_id)
        if kyc_doc:
            if full_name is not None:
                kyc_doc["full_name"] = full_name.strip()
            if email is not None:
                kyc_doc["email"] = email.strip().lower()
            if mobile_number is not None:
                digits = re.sub(r"\D", "", mobile_number)
                if len(digits) < 10:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mobile number.")
                kyc_doc["mobile_number"] = digits[-10:]
            kyc_doc["updated_at"] = now
            firebase_service.set_document(KYC_COL, user_id, kyc_doc)

        self._record_admin_activity(
            actor_uid=admin_uid,
            action="customer_profile_updated",
            customer_id=user_id,
            affected_record="user_profile",
            previous_value=str(prev_snapshot),
            updated_value=str(
                {
                    "full_name": user_doc.get("full_name"),
                    "email": user_doc.get("email"),
                    "mobile_number": mobile_number,
                }
            ),
            reason=reason,
        )
        return self.admin_get_customer_full_profile(user_id)

    def _notify(self, user_id: str, message: str) -> None:
        nid = f"ntf_{uuid4().hex[:10]}"
        firebase_service.set_document(
            NOTIFS_COL, nid, {"notification_id": nid, "user_id": user_id, "message": message, "created_at": _now_iso()}
        )

    def _record_admin_activity(
        self,
        *,
        actor_uid: str,
        action: str,
        customer_id: str,
        affected_record: str,
        previous_value: Any,
        updated_value: Any,
        reason: str,
        related_id: Optional[str] = None,
    ) -> None:
        actor_doc = firebase_service.get_document(USERS_COL, actor_uid) or {}
        actor_name = str(actor_doc.get("full_name") or actor_doc.get("email") or actor_uid)
        hid = f"act_{uuid4().hex[:12]}"
        firebase_service.set_document(
            ADMIN_ACTIVITY_HISTORY_COL,
            hid,
            {
                "history_id": hid,
                "actor_uid": actor_uid,
                "actor_name": actor_name,
                "action": action,
                "customer_id": customer_id,
                "affected_record": affected_record,
                "previous_value": previous_value,
                "updated_value": updated_value,
                "reason": reason,
                "related_id": related_id,
                "timestamp": _now_iso(),
            },
        )

    def admin_list_activity_history(self, limit: int = 100) -> List[Dict[str, Any]]:
        rows = firebase_service.list_documents(ADMIN_ACTIVITY_HISTORY_COL)
        rows.sort(key=lambda r: str(r.get("timestamp", "")), reverse=True)
        return rows[:limit]

    def _audit(self, actor_uid: str, action: str, target_uid: str, details: str) -> None:
        lid = f"log_{uuid4().hex[:10]}"
        ts = _now_iso()
        firebase_service.set_document(
            ACCOUNT_AUDIT_COL,
            lid,
            {
                "audit_id": lid,
                "actor_uid": actor_uid,
                "action": action,
                "target_uid": target_uid,
                "details": details,
                "timestamp": ts,
            },
        )


subscription_service = SubscriptionService()

