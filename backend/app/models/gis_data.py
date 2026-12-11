from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl


class GISDataAccessType(str, Enum):
    OFFICIAL_DOWNLOAD = "official_download"
    AUTHORIZED_HOSTED = "authorized_hosted"
    OFFICIAL_EXTERNAL = "official_external"
    MAP_SERVICE = "map_service"
    METADATA_ONLY = "metadata_only"
    RESTRICTED = "restricted"


class VectorMetadata(BaseModel):
    geometry_type: Optional[str] = None
    feature_count: Optional[int] = None
    attribute_schema: Dict[str, str] = Field(default_factory=dict)
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    layer_names: List[str] = Field(default_factory=list)
    geometry_valid: Optional[bool] = None


class RasterMetadata(BaseModel):
    width: Optional[int] = None
    height: Optional[int] = None
    band_count: Optional[int] = None
    pixel_size: Optional[str] = None
    nodata_value: Optional[str] = None
    data_type: Optional[str] = None
    geotransform: Optional[List[float]] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    band_descriptions: List[str] = Field(default_factory=list)
    bounding_box: Optional[List[float]] = None
    compression: Optional[str] = None


class GISDatasetBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=300)
    description: str = Field(..., min_length=5, max_length=4000)
    subcategory: Optional[str] = None
    dataset_type: str = Field(default="vector", pattern="^(vector|raster|map_service|tabular)$")
    file_format: str = "GEOJSON"
    available_formats: List[str] = Field(default_factory=list)
    keywords: List[str] = Field(default_factory=list)

    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    sub_district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = Field(default=None, min_length=4, max_length=4)
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    coordinate_units: Optional[str] = None

    vector_metadata: Optional[VectorMetadata] = None
    raster_metadata: Optional[RasterMetadata] = None
    shapefile_components: List[str] = Field(default_factory=list)

    source_id: str = "src-datagovin"
    source_agency: str = "Data.gov.in (OGD India)"
    department: Optional[str] = None
    official_website: Optional[HttpUrl] = None
    original_url: HttpUrl
    authorized_download_url: Optional[HttpUrl] = None
    storage_path: Optional[str] = None
    file_name: Optional[str] = None
    file_size: Optional[str] = None
    checksum_sha256: Optional[str] = None
    publication_date: Optional[str] = None

    licence: str = "Licence information not verified."
    attribution: Optional[str] = None
    redistribution_allowed: Optional[bool] = None
    access_restrictions: Optional[str] = None
    access_type: GISDataAccessType = GISDataAccessType.OFFICIAL_EXTERNAL
    preview_available: bool = False
    download_available: bool = False
    preview_geojson: Optional[Dict[str, Any]] = None


class GISDatasetCreate(GISDatasetBase):
    pass


class GISDatasetUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    subcategory: Optional[str] = None
    file_format: Optional[str] = None
    available_formats: Optional[List[str]] = None
    state: Optional[str] = None
    district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    licence: Optional[str] = None
    access_type: Optional[GISDataAccessType] = None
    access_restrictions: Optional[str] = None
    preview_available: Optional[bool] = None
    download_available: Optional[bool] = None
    authorized_download_url: Optional[HttpUrl] = None


class GISDatasetRecord(GISDatasetBase):
    resource_id: str
    verification_status: str = "pending"
    resource_status: str = "draft"
    availability_status: str = "unavailable"
    file_validation_status: str = "unvalidated"
    last_verified_at: Optional[str] = None
    created_at: str
    updated_at: str


class GISValidationReport(BaseModel):
    resource_id: str
    valid: bool
    detected_format: Optional[str] = None
    crs: Optional[str] = None
    warnings: List[str] = Field(default_factory=list)
    checked_at: str


class GISImportRowError(BaseModel):
    row_number: int
    title: Optional[str] = None
    reason: str


class GISImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid_count: int
    imported_count: int
    rejected_count: int
    errors: List[GISImportRowError] = Field(default_factory=list)
    preview_items: List[Dict[str, Any]] = Field(default_factory=list)
