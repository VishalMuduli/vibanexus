from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl


class ToposheetAccessType(str, Enum):
    OFFICIAL_DOWNLOAD = "official_download"
    AUTHORIZED_HOSTED = "authorized_hosted"
    OFFICIAL_EXTERNAL = "official_external"
    MAP_SERVICE = "map_service"
    METADATA_ONLY = "metadata_only"
    RESTRICTED = "restricted"


class ToposheetAvailabilityStatus(str, Enum):
    AVAILABLE = "available"
    UNAVAILABLE = "unavailable"
    RESTRICTED = "restricted"
    EXPIRED = "expired"


class ToposheetBase(BaseModel):
    sheet_number: str = Field(..., min_length=2, max_length=64)
    sheet_name: Optional[str] = Field(default=None, max_length=200)
    map_series: Optional[str] = Field(default=None, max_length=120)
    map_series_id: Optional[str] = Field(default=None, max_length=64)
    scale: Optional[str] = Field(default=None, max_length=32)
    edition: Optional[str] = Field(default=None, max_length=64)
    publication_year: Optional[str] = Field(default=None, max_length=16)
    revision_year: Optional[str] = Field(default=None, max_length=16)
    organization: str = "Survey of India"
    language: Optional[str] = "English"

    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    subdivision: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = Field(
        default=None, min_length=4, max_length=4
    )  # [min_lon, min_lat, max_lon, max_lat]
    footprint_geojson: Optional[Dict[str, Any]] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None

    available_formats: List[str] = Field(default_factory=list)
    file_size: Optional[str] = None
    checksum_sha256: Optional[str] = None
    source_id: str = "src-soi"
    official_source_url: HttpUrl
    authorized_download_url: Optional[HttpUrl] = None
    hosted_storage_path: Optional[str] = None
    licence: str = "Licence information not verified."
    attribution: str = "Survey of India"
    access_type: ToposheetAccessType = ToposheetAccessType.OFFICIAL_EXTERNAL
    access_restrictions: Optional[str] = None


class ToposheetCreate(ToposheetBase):
    pass


class ToposheetUpdate(BaseModel):
    sheet_name: Optional[str] = None
    map_series: Optional[str] = None
    map_series_id: Optional[str] = None
    scale: Optional[str] = None
    edition: Optional[str] = None
    publication_year: Optional[str] = None
    revision_year: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    subdivision: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    footprint_geojson: Optional[Dict[str, Any]] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    available_formats: Optional[List[str]] = None
    file_size: Optional[str] = None
    official_source_url: Optional[HttpUrl] = None
    authorized_download_url: Optional[HttpUrl] = None
    licence: Optional[str] = None
    access_type: Optional[ToposheetAccessType] = None
    access_restrictions: Optional[str] = None
    availability_status: Optional[ToposheetAvailabilityStatus] = None


class ToposheetRecord(ToposheetBase):
    sheet_id: str
    resource_id: str
    availability_status: ToposheetAvailabilityStatus = ToposheetAvailabilityStatus.UNAVAILABLE
    verification_status: str = "pending_verification"
    resource_status: str = "draft"
    last_checked: Optional[str] = None
    created_at: str
    updated_at: str


class ToposheetVerifyRequest(BaseModel):
    status: str = Field(..., pattern="^(pending_verification|verified|restricted|unavailable|rejected)$")
    notes: str = "Reviewed by administrator."


class ToposheetImportRowError(BaseModel):
    row_number: int
    sheet_number: Optional[str] = None
    reason: str


class ToposheetImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid_count: int
    imported_count: int
    rejected_count: int
    errors: List[ToposheetImportRowError] = Field(default_factory=list)
    preview_sheets: List[Dict[str, Any]] = Field(default_factory=list)
