from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class UpdateType(str, Enum):
    FILE_REPLACEMENT = "file_replacement"
    FILE_ADDITION = "file_addition"
    FILE_REMOVAL = "file_removal"
    METADATA_UPDATE = "metadata_update"
    COVERAGE_UPDATE = "coverage_update"
    CRS_UPDATE = "crs_update"
    FORMAT_UPDATE = "format_update"
    DESCRIPTION_UPDATE = "description_update"
    CATEGORY_UPDATE = "category_update"
    LICENCE_UPDATE = "licence_update"
    PREVIEW_UPDATE = "preview_update"
    CORRECTION = "correction"
    NEW_VERSION = "new_version"
    VERSION_RESTORATION = "version_restoration"


class UpdateVerificationStatus(str, Enum):
    PENDING_VERIFICATION = "pending_verification"
    UNDER_REVIEW = "under_review"
    VERIFICATION_PASSED = "verification_passed"
    VERIFICATION_FAILED = "verification_failed"
    REQUIRES_CORRECTION = "requires_correction"


class UpdateApprovalStatus(str, Enum):
    DRAFT = "draft"
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    REJECTED = "rejected"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class ResourceUpdateCreate(BaseModel):
    resource_id: str = Field(..., min_length=2, max_length=120)
    update_type: UpdateType = UpdateType.METADATA_UPDATE
    new_version: str = Field(..., min_length=1, max_length=40)
    update_description: str = Field(..., min_length=3, max_length=2000)
    update_reason: Optional[str] = Field(default=None, max_length=1000)
    updated_metadata: Dict[str, Any] = Field(default_factory=dict)
    associated_file_ids: List[str] = Field(default_factory=list)
    internal_remarks: Optional[str] = Field(default=None, max_length=1000)


class ResourceUpdatePatch(BaseModel):
    update_description: Optional[str] = Field(default=None, max_length=2000)
    update_reason: Optional[str] = Field(default=None, max_length=1000)
    updated_metadata: Optional[Dict[str, Any]] = None
    associated_file_ids: Optional[List[str]] = None
    internal_remarks: Optional[str] = Field(default=None, max_length=1000)


class ResourceUpdateRecord(BaseModel):
    update_id: str
    resource_id: str
    resource_title: str = ""
    update_type: UpdateType
    previous_version: str = "1.0"
    new_version: str
    previous_version_id: Optional[str] = None
    new_version_id: Optional[str] = None
    update_description: str
    update_reason: Optional[str] = None
    metadata_changes: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    file_changes: List[Dict[str, Any]] = Field(default_factory=list)
    associated_file_ids: List[str] = Field(default_factory=list)
    verification_status: UpdateVerificationStatus = UpdateVerificationStatus.PENDING_VERIFICATION
    verification_details: Dict[str, Any] = Field(default_factory=dict)
    approval_status: UpdateApprovalStatus = UpdateApprovalStatus.PENDING_APPROVAL
    rejection_reason: Optional[str] = None
    correction_notes: Optional[str] = None
    internal_remarks: Optional[str] = None
    submitted_by: str
    submitted_at: str
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    approved_by: Optional[str] = None
    approved_at: Optional[str] = None
    published_at: Optional[str] = None
    created_at: str
    updated_at: str


class ResourceVersionRecord(BaseModel):
    version_id: str
    resource_id: str
    version_number: str
    version_description: str
    previous_version_id: Optional[str] = None
    file_ids: List[str] = Field(default_factory=list)
    file_names: List[str] = Field(default_factory=list)
    file_formats: List[str] = Field(default_factory=list)
    file_sizes: Dict[str, int] = Field(default_factory=dict)
    checksum_information: Dict[str, str] = Field(default_factory=dict)
    metadata_snapshot: Dict[str, Any] = Field(default_factory=dict)
    verification_status: str = "verified"
    publication_status: str = "published"
    created_by: str
    created_at: str


class ResourceChangeLogRecord(BaseModel):
    change_id: str
    resource_id: str
    update_id: str
    field_name: str
    previous_value: Any = None
    new_value: Any = None
    changed_by: str
    changed_at: str


class UpdateNotificationRecord(BaseModel):
    notification_id: str
    event_type: str
    update_id: str
    resource_id: str
    title: str
    message: str
    read: bool = False
    created_at: str


class ResourceUpdateSettingsConfig(BaseModel):
    versioning_enabled: bool = True
    automatic_change_detection_enabled: bool = True
    manual_verification_required: bool = True
    approval_required: bool = True
    in_app_notifications_enabled: bool = True
    retention_days: int = Field(default=365, ge=30, le=3650)
    updated_by: Optional[str] = None
    updated_at: Optional[str] = None


class UpdateDecisionPayload(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=1000)
    publish_immediately: bool = True
