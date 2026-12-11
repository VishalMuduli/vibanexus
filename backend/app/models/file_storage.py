from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class FileValidationStatus(str, Enum):
    VALIDATION_PENDING = "validation_pending"
    VALID = "valid"
    INVALID = "invalid"


class FileVerificationStatus(str, Enum):
    VERIFICATION_REQUIRED = "verification_required"
    VERIFIED = "verified"
    REJECTED = "rejected"


class FileAvailabilityStatus(str, Enum):
    UPLOADED = "uploaded"
    AVAILABLE = "available"
    MISSING = "missing"
    ARCHIVED = "archived"


class StorageSettingsConfig(BaseModel):
    max_file_size_mb: int = Field(default=50, ge=1, le=500)
    max_files_per_operation: int = Field(default=10, ge=1, le=50)
    max_zip_expansion_mb: int = Field(default=200, ge=1, le=2000)
    max_zip_entries: int = Field(default=200, ge=1, le=2000)
    allowed_extensions: List[str] = Field(
        default_factory=lambda: [
            ".shp", ".shx", ".dbf", ".prj", ".cpg", ".geojson", ".json", ".kml", ".kmz",
            ".gpkg", ".gml", ".csv", ".tif", ".tiff", ".dem", ".jpg", ".jpeg", ".png",
            ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".txt", ".zip",
        ]
    )


class ResourceFileRecord(BaseModel):
    file_id: str
    resource_id: str
    original_filename: str
    stored_filename: str
    file_extension: str
    detected_format: str
    mime_type: str
    file_size_bytes: int
    checksum_sha256: str
    storage_provider: str = "firebase_storage"
    storage_path: str
    is_primary: bool = True
    crs: Optional[str] = None
    validation_status: FileValidationStatus = FileValidationStatus.VALIDATION_PENDING
    verification_status: FileVerificationStatus = FileVerificationStatus.VERIFICATION_REQUIRED
    availability_status: FileAvailabilityStatus = FileAvailabilityStatus.UPLOADED
    malware_scan_status: str = "not_configured"
    rejection_reason: Optional[str] = None
    uploaded_by: str
    uploaded_at: str
    updated_at: str


class ResourceFileUpdate(BaseModel):
    is_primary: Optional[bool] = None
    crs: Optional[str] = None
    detected_format: Optional[str] = None


class FileValidationReport(BaseModel):
    report_id: str
    file_id: str
    is_valid: bool
    detected_format: str
    details: Dict[str, Any] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)
    validated_at: str


class FileUploadLogRecord(BaseModel):
    upload_id: str
    file_id: Optional[str] = None
    resource_id: str
    original_filename: str
    uploaded_by: str
    upload_result: str  # success | failed
    validation_result: Optional[str] = None
    storage_path: Optional[str] = None
    file_size_bytes: int = 0
    checksum_sha256: Optional[str] = None
    error_details: Optional[str] = None
    timestamp: str


class StorageSummaryResponse(BaseModel):
    total_files: int = 0
    total_bytes: int = 0
    by_format: Dict[str, int] = Field(default_factory=dict)
    archived_files: int = 0
    missing_files: int = 0
    unverified_files: int = 0
    storage_provider: str = "firebase_storage"
