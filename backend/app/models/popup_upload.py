from enum import Enum
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class UploadCategoryKey(str, Enum):
    AADHAAR_FRONT = "aadhaar_front"
    AADHAAR_BACK = "aadhaar_back"
    PAN_CARD = "pan_card"
    E_AADHAAR = "e_aadhaar"
    E_PAN = "e_pan"
    OTHER_IDENTITY = "other_identity"
    PHOTO = "photo"
    GENERAL = "general"


class UploadCategoryConfig(BaseModel):
    category: str
    label: str
    max_size_mb: float = Field(gt=0, le=25)
    allowed_extensions: List[str] = Field(default_factory=lambda: ["pdf", "jpg", "jpeg", "png"])
    allowed_mime_types: List[str] = Field(
        default_factory=lambda: ["application/pdf", "image/jpeg", "image/png"]
    )
    max_files: int = Field(default=1, ge=1, le=10)
    enabled: bool = True


class UploadSettingsConfig(BaseModel):
    categories: Dict[str, UploadCategoryConfig] = Field(default_factory=dict)
    updated_at: Optional[str] = None
    updated_by: Optional[str] = None


class PopupCategory(str, Enum):
    IDENTITY_DOCUMENT_UPLOAD = "identity_document_upload"
    IDENTITY_VERIFICATION_INFO = "identity_verification_info"
    SUBSCRIPTION_OFFERS = "subscription_offers"
    PAYMENT_NOTIFICATIONS = "payment_notifications"
    WEBSITE_ANNOUNCEMENTS = "website_announcements"
    MAINTENANCE_NOTIFICATIONS = "maintenance_notifications"
    IMPORTANT_CUSTOMER_NOTICES = "important_customer_notices"


class PopupDisplayPosition(str, Enum):
    CENTER = "center"
    TOP_BANNER = "top_banner"
    BOTTOM_RIGHT = "bottom_right"


class PopupAppearance(str, Enum):
    STANDARD = "standard"
    HIGHLIGHT = "highlight"
    WARNING = "warning"
    MINIMAL = "minimal"


class PopupFrequency(str, Enum):
    ONCE_PER_SESSION = "once_per_session"
    ONCE_PER_DAY = "once_per_day"
    ALWAYS = "always"
    ONCE_EVER = "once_ever"


class PopupAudience(str, Enum):
    ALL = "all"
    AUTHENTICATED = "authenticated"
    UNVERIFIED_KYC = "unverified_kyc"
    FREE_USERS = "free_users"
    PAID_USERS = "paid_users"


class PopupCreateRequest(BaseModel):
    category: PopupCategory
    title: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=400)
    content: str = Field(default="", max_length=4000)
    banner_url: Optional[str] = Field(default=None, max_length=1000)
    display_position: PopupDisplayPosition = PopupDisplayPosition.CENTER
    appearance: PopupAppearance = PopupAppearance.STANDARD
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    display_frequency: PopupFrequency = PopupFrequency.ONCE_PER_SESSION
    target_audience: PopupAudience = PopupAudience.ALL
    priority: int = Field(default=10, ge=1, le=100)
    enabled: bool = True
    published: bool = False


class PopupUpdateRequest(BaseModel):
    category: Optional[PopupCategory] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=400)
    content: Optional[str] = Field(default=None, max_length=4000)
    banner_url: Optional[str] = Field(default=None, max_length=1000)
    display_position: Optional[PopupDisplayPosition] = None
    appearance: Optional[PopupAppearance] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    display_frequency: Optional[PopupFrequency] = None
    target_audience: Optional[PopupAudience] = None
    priority: Optional[int] = Field(default=None, ge=1, le=100)
    enabled: Optional[bool] = None
    published: Optional[bool] = None


class PopupRecord(BaseModel):
    popup_id: str
    category: PopupCategory
    title: str
    description: str = ""
    content: str = ""
    banner_url: Optional[str] = None
    display_position: PopupDisplayPosition = PopupDisplayPosition.CENTER
    appearance: PopupAppearance = PopupAppearance.STANDARD
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    display_frequency: PopupFrequency = PopupFrequency.ONCE_PER_SESSION
    target_audience: PopupAudience = PopupAudience.ALL
    priority: int = 10
    enabled: bool = True
    published: bool = False
    is_mandatory: bool = False
    created_at: str
    updated_at: str
    updated_by: Optional[str] = None
