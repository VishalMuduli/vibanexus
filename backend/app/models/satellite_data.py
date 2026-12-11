from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl

SATELLITE_CATEGORIES = [
    {"id": "optical", "name": "Optical Satellite Imagery"},
    {"id": "radar", "name": "Radar Satellite Data (SAR)"},
    {"id": "land_environment", "name": "Land and Environment Products"},
    {"id": "elevation", "name": "Elevation and Terrain (DEM/DSM)"},
    {"id": "thematic_derived", "name": "Thematic and Derived Products (NDVI/NDWI)"},
]


class SatelliteAccessType(str, Enum):
    OFFICIAL_DOWNLOAD = "official_download"
    AUTHORIZED_HOSTED = "authorized_hosted"
    OFFICIAL_EXTERNAL = "official_external"
    MAP_SERVICE = "map_service"
    METADATA_ONLY = "metadata_only"
    RESTRICTED = "restricted"


class SatelliteProductBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=300)
    description: str = Field(..., min_length=5, max_length=4000)
    product_category: str = "optical"
    product_type: str = "Multispectral"
    keywords: List[str] = Field(default_factory=list)

    mission_name: Optional[str] = None
    satellite_name: Optional[str] = None
    sensor_name: Optional[str] = None
    sensor_type: Optional[str] = None  # Optical | Radar
    product_level: Optional[str] = None
    processing_level: Optional[str] = None
    scene_id: Optional[str] = None
    acquisition_date: Optional[str] = None
    processing_date: Optional[str] = None
    publication_date: Optional[str] = None

    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = Field(default=None, min_length=4, max_length=4)
    footprint_geojson: Optional[Dict[str, Any]] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None

    spatial_resolution: Optional[str] = None
    raster_dimensions: Optional[str] = None
    band_count: Optional[int] = None
    band_information: List[str] = Field(default_factory=list)
    file_format: str = "GEOTIFF"
    available_formats: List[str] = Field(default_factory=list)
    file_size: Optional[str] = None
    processing_method: Optional[str] = None

    source_id: str = "src-bhuvan"
    source_agency: str = "ISRO Bhuvan"
    official_source_url: HttpUrl
    authorized_download_url: Optional[HttpUrl] = None
    service_endpoint: Optional[HttpUrl] = None
    licence: str = "Licence information not verified."
    attribution: str = "NRSC / ISRO Bhuvan"
    access_type: SatelliteAccessType = SatelliteAccessType.OFFICIAL_EXTERNAL
    access_restrictions: Optional[str] = None
    preview_available: bool = False
    download_available: bool = False


class SatelliteProductCreate(SatelliteProductBase):
    pass


class SatelliteProductUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    product_category: Optional[str] = None
    product_type: Optional[str] = None
    mission_name: Optional[str] = None
    satellite_name: Optional[str] = None
    sensor_name: Optional[str] = None
    acquisition_date: Optional[str] = None
    spatial_resolution: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    licence: Optional[str] = None
    access_type: Optional[SatelliteAccessType] = None
    preview_available: Optional[bool] = None
    download_available: Optional[bool] = None
    authorized_download_url: Optional[HttpUrl] = None


class SatelliteProductRecord(SatelliteProductBase):
    resource_id: str
    verification_status: str = "pending_verification"
    resource_status: str = "draft"
    availability_status: str = "unavailable"
    last_verified_at: Optional[str] = None
    created_at: str
    updated_at: str


class SatelliteImportRowError(BaseModel):
    row_number: int
    title: Optional[str] = None
    reason: str


class SatelliteImportResult(BaseModel):
    dry_run: bool
    total_rows: int
    valid_count: int
    imported_count: int
    rejected_count: int
    errors: List[SatelliteImportRowError] = Field(default_factory=list)
    preview_items: List[Dict[str, Any]] = Field(default_factory=list)
