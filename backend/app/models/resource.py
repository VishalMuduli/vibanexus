from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field, HttpUrl


class ResourceCategory(str, Enum):
    TOPOSHEET = "toposheet"
    GIS_DATA = "gis_data"
    GOVERNMENT_DOCUMENT = "government_document"
    SATELLITE_DATA = "satellite_data"
    MAP_GALLERY = "map_gallery"


class ResourceFormat(str, Enum):
    KML = "KML"
    KMZ = "KMZ"
    SHP = "SHP"
    GEOJSON = "GEOJSON"
    WMS = "WMS"
    WMTS = "WMTS"
    GEOTIFF = "GEOTIFF"
    DEM = "DEM"
    PDF = "PDF"
    CSV = "CSV"
    OTHER = "OTHER"


class DownloadOrigin(str, Enum):
    OFFICIAL_HOSTED = "official_hosted"
    EXTERNAL_OFFICIAL = "external_official"
    ARCHIVED_MIRROR = "archived_mirror"


class VerificationStatus(str, Enum):
    VERIFIED = "verified"
    PENDING = "pending"
    UNREACHABLE = "unreachable"
    UNVERIFIED = "unverified"


class SpatialBounds(BaseModel):
    min_lon: float = Field(..., ge=-180.0, le=180.0)
    min_lat: float = Field(..., ge=-90.0, le=90.0)
    max_lon: float = Field(..., ge=-180.0, le=180.0)
    max_lat: float = Field(..., ge=-90.0, le=90.0)


class CatalogueResourceBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=300)
    description: str = Field(..., min_length=5, max_length=4000)
    category: ResourceCategory
    source_id: str
    source_agency: str
    original_url: HttpUrl
    download_url: Optional[HttpUrl] = None
    download_origin: DownloadOrigin = DownloadOrigin.EXTERNAL_OFFICIAL
    file_format: ResourceFormat
    licence: str = Field(..., min_length=2, max_length=250)
    tags: List[str] = Field(default_factory=list)
    subcategory: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    state_or_region: Optional[str] = None
    spatial_bounds: Optional[SpatialBounds] = None
    crs: Optional[str] = None
    featured: bool = False
    source_updated_at: Optional[str] = None


class CatalogueResourceCreate(CatalogueResourceBase):
    pass


class CatalogueResourceUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=300)
    description: Optional[str] = Field(default=None, min_length=5, max_length=4000)
    category: Optional[ResourceCategory] = None
    download_url: Optional[HttpUrl] = None
    download_origin: Optional[DownloadOrigin] = None
    file_format: Optional[ResourceFormat] = None
    licence: Optional[str] = None
    tags: Optional[List[str]] = None
    state_or_region: Optional[str] = None
    spatial_bounds: Optional[SpatialBounds] = None
    crs: Optional[str] = None
    verification_status: Optional[VerificationStatus] = None


class CatalogueResource(CatalogueResourceBase):
    id: str
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    last_verified_at: Optional[str] = None
    created_at: str
    updated_at: str
