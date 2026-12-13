from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class PlanCode(str, Enum):
    FREE_TRIAL = "free_trial"
    BASIC = "basic"
    STANDARD = "standard"
    PREMIUM = "premium"


class KycStatus(str, Enum):
    NOT_SUBMITTED = "not_submitted"
    DOCUMENTS_SUBMITTED = "documents_submitted"
    PROCESSING = "processing"
    AI_VERIFICATION_COMPLETED = "ai_verification_completed"
    OFFICIAL_VERIFICATION_PENDING = "official_verification_pending"
    MANUAL_REVIEW_REQUIRED = "manual_review_required"
    PENDING_VERIFICATION = "pending_verification"
    APPROVED = "approved"
    REJECTED = "rejected"
    RESUBMISSION_REQUIRED = "resubmission_required"
    SUSPENDED = "suspended"


class PaymentMethod(str, Enum):
    UPI = "upi"
    DEBIT_CARD = "debit_card"
    CREDIT_CARD = "credit_card"
    NET_BANKING = "net_banking"


class SubscriptionPlanConfig(BaseModel):
    plan_code: PlanCode
    name: str
    price_inr: int = Field(..., ge=0)
    validity_days: int = Field(..., ge=1)
    daily_download_limit: int = Field(..., ge=1)
    is_active: bool = True
    description: str = ""


class KycSubmissionRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=200)
    mobile_number: str = Field(..., min_length=10, max_length=15)
    email: str
    aadhaar_or_vid: str = Field(..., min_length=4, max_length=24)
    pan_number: str = Field(..., min_length=10, max_length=10)
    date_of_birth: Optional[str] = Field(default=None, max_length=20)
    consent_accepted: bool = True
    third_party_ai_consent: bool = False


class DocumentForensicsReport(BaseModel):
    doc_type: str
    detected_class: str = "unknown"  # aadhaar_card | e_aadhaar_pdf | aadhaar_masked_pdf | pan_card | e_pan_pdf | photograph | unknown
    class_confidence: float = 0.0
    ocr_status: str = "not_run"  # extracted | partial | unavailable | password_protected | failed
    ocr_confidence: float = 0.0
    extracted_fields: Dict[str, Any] = Field(default_factory=dict)  # always masked!
    quality_passed: bool = False
    quality_metrics: Dict[str, Any] = Field(default_factory=dict)
    manipulation_detected: bool = False
    manipulation_indicators: List[str] = Field(default_factory=list)
    ela_score: Optional[float] = None
    layout_valid: bool = False
    layout_anchors_found: List[str] = Field(default_factory=list)
    file_sha256: str = ""
    perceptual_dhash: Optional[str] = None
    duplicate_doc_detected: bool = False
    duplicate_user_ids: List[str] = Field(default_factory=list)
    risk_indicators: List[str] = Field(default_factory=list)
    analyzed_at: str = ""


class CrossDocumentMatchResult(BaseModel):
    name_match_level: str = "not_evaluated"  # exact | strong_match | partial_or_initial_match | mismatch | not_evaluated
    name_similarity: float = 0.0
    dob_match: str = "not_available"  # match | year_match | mismatch | not_available
    classification_consistent: bool = False
    notes: List[str] = Field(default_factory=list)


class KycProfileRecord(BaseModel):
    kyc_id: str
    user_id: str
    full_name: str
    mobile_number: str
    mobile_verified: bool = False
    email: str
    email_verified: bool = False
    aadhaar_masked: str
    pan_masked: str
    date_of_birth: Optional[str] = None
    status: KycStatus = KycStatus.PROCESSING
    aadhaar_front_uploaded: bool = False
    aadhaar_back_uploaded: bool = False
    pan_card_uploaded: bool = False
    photo_uploaded: bool = False
    e_aadhaar_uploaded: bool = False
    e_pan_uploaded: bool = False
    consent_accepted: bool = True
    third_party_ai_consent: bool = False
    consent_timestamp: Optional[str] = None
    rejection_remarks: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    submitted_at: str
    updated_at: str
    # AI/ML Verification & Fraud Detection fields
    risk_score: float = 0.0
    risk_level: str = "low"  # low | medium | high | critical
    ocr_status: str = "pending"
    authenticity_status: str = "pending"
    aadhaar_verification_result: Optional[str] = None
    pan_verification_result: Optional[str] = None
    aadhaar_official_status: str = "not_checked"  # verified | failed | unavailable | pending | not_checked
    pan_official_status: str = "not_checked"  # verified | failed | unavailable | pending | not_checked
    duplicate_alert: bool = False
    risk_indicators: List[str] = Field(default_factory=list)
    ai_explanation: Optional[str] = None
    decision_reasons: List[str] = Field(default_factory=list)
    cross_document_match: Optional[CrossDocumentMatchResult] = None
    document_reports: Dict[str, DocumentForensicsReport] = Field(default_factory=dict)
    evaluated_at: Optional[str] = None
    retention_expires_at: Optional[str] = None


class KycReviewRequest(BaseModel):
    decision: str  # approved | rejected | resubmission_required | suspended
    remarks: Optional[str] = None


class AccountActionRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class RefundRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)
    amount_inr: Optional[int] = Field(default=None, ge=1)


class AdminCustomerUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    email: Optional[str] = None
    mobile_number: Optional[str] = Field(default=None, min_length=10, max_length=15)
    organization: Optional[str] = Field(default=None, max_length=200)
    designation: Optional[str] = Field(default=None, max_length=200)
    reason: Optional[str] = Field(default="Administrative profile update", max_length=500)


class AdminKycNotificationRecord(BaseModel):
    notification_id: str
    kyc_id: str
    user_id: str
    customer_name: str
    email: str
    mobile_number: str
    kyc_status: str
    submitted_at: str
    submission_date: str
    submission_time: str
    status: str = "pending"  # pending | completed
    title: str = "New KYC Verification Request"
    message: str = "A customer has submitted identity documents for verification."
    created_at: str
    updated_at: str
    completed_at: Optional[str] = None
    completed_by: Optional[str] = None
    action_taken: Optional[str] = None


class PaymentOrderRequest(BaseModel):
    plan_code: PlanCode
    payment_method: PaymentMethod


class PaymentVerifyRequest(BaseModel):
    order_id: str
    transaction_id: str
    payment_status: str  # paid | failed | pending
    gateway_signature: Optional[str] = None


class PaymentTransactionRecord(BaseModel):
    transaction_id: str
    order_id: str
    user_id: str
    plan_code: PlanCode
    amount_inr: int
    payment_method: PaymentMethod
    payment_status: str  # paid | failed | pending | refunded
    receipt_number: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    refund_id: Optional[str] = None
    refund_reason: Optional[str] = None
    refunded_at: Optional[str] = None
    created_at: str


class UserSubscriptionRecord(BaseModel):
    subscription_id: str
    user_id: str
    plan_code: PlanCode
    plan_name: str
    price_inr: int
    daily_download_limit: int
    status: str  # active | expired | suspended | superseded | refunded
    started_at: str
    expires_at: str
    activated_by: str = "system"
    payment_transaction_id: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None


class UserDashboardSummary(BaseModel):
    user_id: str
    kyc_status: KycStatus
    kyc_profile: Optional[KycProfileRecord] = None
    masked_aadhaar: Optional[str] = None
    masked_pan: Optional[str] = None
    account_status: str = "active"
    full_name: str = ""
    email: str = ""
    mobile_number: str = ""
    free_trial_used: bool
    subscription: Optional[UserSubscriptionRecord] = None
    daily_limit: int = 0
    downloads_used_today: int = 0
    remaining_today: int = 0
    ist_date: str
    next_reset_at_ist: str
    payments: List[PaymentTransactionRecord] = Field(default_factory=list)
    notifications: List[Dict[str, Any]] = Field(default_factory=list)
    download_history: List[Dict[str, Any]] = Field(default_factory=list)
    uploaded_files: List[Dict[str, Any]] = Field(default_factory=list)
