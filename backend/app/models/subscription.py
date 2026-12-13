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
    aadhaar_or_vid: str = Field(..., min_length=8, max_length=20)
    pan_number: str = Field(..., min_length=10, max_length=10)
    consent_accepted: bool = True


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
    status: KycStatus = KycStatus.PENDING_VERIFICATION
    aadhaar_front_uploaded: bool = False
    aadhaar_back_uploaded: bool = False
    pan_card_uploaded: bool = False
    photo_uploaded: bool = False
    consent_accepted: bool = True
    consent_timestamp: Optional[str] = None
    rejection_remarks: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    submitted_at: str
    updated_at: str


class KycReviewRequest(BaseModel):
    decision: str  # approved | rejected | resubmission_required | suspended
    remarks: Optional[str] = None


class AccountActionRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class RefundRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)
    amount_inr: Optional[int] = Field(default=None, ge=1)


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
