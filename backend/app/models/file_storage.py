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
    max_file_size_mb: int = Field(default=1024, ge=1, le=4096)
    max_files_per_operation: int = Field(default=50, ge=1, le=200)
    max_zip_expansion_mb: int = Field(default=500, ge=1, le=4096)
    max_zip_entries: int = Field(default=500, ge=1, le=5000)
    allowed_extensions: List[str] = Field(
        default_factory=lambda: [
            # Images
            ".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp", ".gif", ".webp", ".svg",
            # GIS & Geospatial Data
            ".shp", ".shx", ".dbf", ".prj", ".cpg", ".sbn", ".sbx",
            ".geojson", ".json", ".kml", ".kmz", ".gpkg", ".gml", ".gpx",
            ".dem", ".img", ".ecw", ".las", ".laz",
            # Documents
            ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt", ".ppt", ".pptx",
            # Raster & Remote Sensing
            ".vrt", ".jp2", ".hdf", ".h5", ".hdf5", ".nc",
            # Archives & Other
            ".xml", ".zip", ".7z", ".rar",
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
    relative_path: Optional[str] = None
    crs: Optional[str] = None
    gis_metadata: Dict[str, Any] = Field(default_factory=dict)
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
