from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DownloadRequestStatus(str, Enum):
    INITIATED = "initiated"
    VALIDATING = "validating"
    AUTHORIZED = "authorized"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    DENIED = "denied"
    EXPIRED = "expired"
    CANCELLED = "cancelled"


class AvailabilityCheckStatus(str, Enum):
    AVAILABLE = "available"
    UNAVAILABLE = "unavailable"
    MISSING = "missing"
    ACCESS_DENIED = "access_denied"
    PENDING_VERIFICATION = "pending_verification"
    VERIFICATION_FAILED = "verification_failed"
    QUARANTINED = "quarantined"
    ARCHIVED = "archived"


class ChecksumVerificationStatus(str, Enum):
    VERIFIED = "verified"
    MISMATCH = "mismatch"
    MISSING_CHECKSUM = "missing_checksum"
    UNVERIFIABLE = "unverifiable"


class DownloadMethod(str, Enum):
    SIGNED_URL = "signed_url"
    BACKEND_STREAM = "backend_stream"
    EXTERNAL_VERIFIED_LINK = "external_verified_link"


class DownloadRequestCreate(BaseModel):
    resource_id: str = Field(..., min_length=2, max_length=120)
    file_id: Optional[str] = Field(default=None, max_length=120)
    file_version_id: Optional[str] = Field(default=None, max_length=120)
    anonymous_session_id: Optional[str] = Field(default=None, max_length=120)


class DownloadRequestRecord(BaseModel):
    download_id: str
    resource_id: str
    resource_title: str = ""
    file_id: Optional[str] = None
    file_name: Optional[str] = None
    file_version_id: Optional[str] = None
    file_format: Optional[str] = None
    file_size_bytes: Optional[int] = None
    user_id: Optional[str] = None
    anonymous_session_id: Optional[str] = None
    access_type: str = "public"
    status: DownloadRequestStatus = DownloadRequestStatus.INITIATED
    verification_status: str = "pending"
    download_method: Optional[DownloadMethod] = None
    requested_at: str
    authorized_at: Optional[str] = None
    expires_at: Optional[str] = None
    completed_at: Optional[str] = None
    failure_reason: Optional[str] = None
    storage_reference: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str


class DownloadAuthorizeResponse(BaseModel):
    download_id: str
    resource_id: str
    file_id: Optional[str] = None
    file_name: Optional[str] = None
    file_format: Optional[str] = None
    file_size_bytes: Optional[int] = None
    status: DownloadRequestStatus
    download_method: DownloadMethod
    download_url: str
    expires_at: Optional[str] = None
    message: str


class DownloadLogRecord(BaseModel):
    log_id: str
    download_id: str
    resource_id: str
    file_id: Optional[str] = None
    event_type: str
    event_timestamp: str
    outcome: str
    verification_result: str
    access_category: str = "public"
    user_id: Optional[str] = None
    anonymous_session_id: Optional[str] = None
    file_size: Optional[int] = None
    error_code: Optional[str] = None
    failure_reason: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class FileAvailabilityCheckRecord(BaseModel):
    check_id: str
    file_id: str
    resource_id: str
    storage_provider: str = "firebase_storage"
    storage_object_exists: bool = False
    availability_status: AvailabilityCheckStatus = AvailabilityCheckStatus.UNAVAILABLE
    file_size: Optional[int] = None
    mime_type: Optional[str] = None
    file_format: Optional[str] = None
    file_version: Optional[str] = None
    checksum: Optional[str] = None
    checksum_algorithm: str = "SHA-256"
    checksum_status: ChecksumVerificationStatus = ChecksumVerificationStatus.UNVERIFIABLE
    checked_at: str
    checked_by: str
    verification_notes: Optional[str] = None


class DownloadSettingsConfig(BaseModel):
    downloads_enabled: bool = True
    public_downloads_enabled: bool = True
    require_login_for_all: bool = False
    signed_url_expiration_seconds: int = Field(default=300, ge=60, le=3600)
    maximum_file_size_mb: int = Field(default=100, ge=1, le=2048)
    rate_limit_per_minute: int = Field(default=30, ge=1, le=600)
    max_concurrent_downloads: int = Field(default=5, ge=1, le=50)
    verify_storage_before_download: bool = True
    verify_checksum_before_download: bool = False
    log_retention_days: int = Field(default=90, ge=7, le=3650)
    allowed_download_methods: List[str] = Field(
        default_factory=lambda: [
            DownloadMethod.SIGNED_URL.value,
            DownloadMethod.BACKEND_STREAM.value,
            DownloadMethod.EXTERNAL_VERIFIED_LINK.value,
        ]
    )
    require_external_link_approval: bool = True
    updated_at: Optional[str] = None
    updated_by: Optional[str] = None


class PublicDownloadableFileItem(BaseModel):
    file_id: Optional[str] = None
    resource_id: str
    file_name: str
    file_format: str
    file_size_bytes: Optional[int] = None
    file_version: str = "v1.0"
    source_name: str = ""
    access_category: str = "public"
    availability_status: AvailabilityCheckStatus = AvailabilityCheckStatus.UNAVAILABLE
    verification_status: str = "pending"
    licence: Optional[str] = None
    last_verified_at: Optional[str] = None
    downloadable: bool = False
    unavailable_reason: Optional[str] = None
    is_external_link: bool = False


class DownloadOverviewStats(BaseModel):
    total_requests: int = 0
    completed_downloads: int = 0
    failed_downloads: int = 0
    denied_downloads: int = 0
    in_progress_downloads: int = 0
    unique_resources_downloaded: int = 0
    unavailable_files: int = 0
    files_requiring_verification: int = 0
    most_downloaded_resources: List[Dict[str, Any]] = Field(default_factory=list)


class AdminVerifyFilePayload(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=1000)
    mark_for_review: bool = False


class AdminRequestReviewPayload(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=1000)
    disable_resource_downloads: bool = False
