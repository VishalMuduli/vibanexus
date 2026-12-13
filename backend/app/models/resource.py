from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field, HttpUrl


class ResourceCategory(str, Enum):
    KML_KMZ = "kml_kmz"
    SHAPEFILES = "shapefiles"
    GEOJSON = "geojson"
    GEOPACKAGE = "geopackage"
    DEM = "dem"
    GEOTIFF_RASTER = "geotiff_raster"
    PDF_MAPS = "pdf_maps"
    IMAGE_MAPS = "image_maps"
    CAD_DXF = "cad_dxf"
    COORDINATE_DATA = "coordinate_data"
    GIS_REFERENCE = "gis_reference"
    GIS_DATA = "gis_data"
    SATELLITE_DATA = "satellite_data"
    MAP_GALLERY = "map_gallery"
    MAP_SERVICES = "map_services"
    ADMINISTRATIVE_BOUNDARIES = "administrative_boundaries"
    ENVIRONMENTAL_DATA = "environmental_data"
    INFRASTRUCTURE_DATA = "infrastructure_data"
    WATER_RESOURCES = "water_resources"
    FOREST_LAND_USE = "forest_land_use"
    OTHER = "other"


class ResourceFormat(str, Enum):
    SHP = "SHP"
    SHX = "SHX"
    DBF = "DBF"
    PRJ = "PRJ"
    GEOJSON = "GEOJSON"
    KML = "KML"
    KMZ = "KMZ"
    GPKG = "GPKG"
    GEOTIFF = "GEOTIFF"
    TIFF = "TIFF"
    IMG = "IMG"
    DEM = "DEM"
    JPEG = "JPEG"
    PNG = "PNG"
    PDF = "PDF"
    DOCX = "DOCX"
    XLSX = "XLSX"
    CSV = "CSV"
    WMS = "WMS"
    WMTS = "WMTS"
    WFS = "WFS"
    XYZ_TILES = "XYZ_TILES"
    DXF = "DXF"
    CAD = "CAD"
    OTHER = "OTHER"


class DownloadOrigin(str, Enum):
    OFFICIAL_HOSTED = "official_hosted"
    EXTERNAL_OFFICIAL = "external_official"
    ARCHIVED_MIRROR = "archived_mirror"
    METADATA_ONLY = "metadata_only"


class VerificationStatus(str, Enum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"
    EXPIRED = "expired"
    UNAVAILABLE = "unavailable"
    UNREACHABLE = "unreachable"
    UNVERIFIED = "unverified"


class ResourceStatus(str, Enum):
    DRAFT = "draft"
    PENDING_VERIFICATION = "pending_verification"
    VERIFIED = "verified"
    PUBLISHED = "published"
    REJECTED = "rejected"
    EXPIRED = "expired"
    UNAVAILABLE = "unavailable"
    ARCHIVED = "archived"


class SpatialBounds(BaseModel):
    min_lon: float = Field(..., ge=-180.0, le=180.0)
    min_lat: float = Field(..., ge=-90.0, le=90.0)
    max_lon: float = Field(..., ge=-180.0, le=180.0)
    max_lat: float = Field(..., ge=-90.0, le=90.0)


class CatalogueResourceBase(BaseModel):
    # A. Basic Information
    title: str = Field(..., min_length=3, max_length=300)
    slug: Optional[str] = None
    description: str = Field(..., min_length=5, max_length=4000)
    short_description: Optional[str] = Field(default=None, max_length=500)
    category: ResourceCategory
    subcategory: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    keywords: List[str] = Field(default_factory=list)
    language: str = "English"
    resource_status: ResourceStatus = ResourceStatus.DRAFT

    # B. Geographic Information
    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    sub_district: Optional[str] = None
    village: Optional[str] = None
    state_or_region: Optional[str] = None
    geographic_coverage: Optional[str] = None
    administrative_level: Optional[str] = None
    spatial_bounds: Optional[SpatialBounds] = None

    # C. Source Information
    source_id: Optional[str] = None
    source_agency: Optional[str] = "ViBa Nexus"
    department: Optional[str] = None
    organization: Optional[str] = None
    official_website: Optional[HttpUrl] = None
    original_url: Optional[HttpUrl] = None
    download_url: Optional[HttpUrl] = None
    source_api_endpoint: Optional[HttpUrl] = None
    source_type: Optional[str] = None
    source_attribution: Optional[str] = None
    download_origin: DownloadOrigin = DownloadOrigin.OFFICIAL_HOSTED

    # D. File Information
    file_format: ResourceFormat
    available_formats: List[ResourceFormat] = Field(default_factory=list)
    file_name: Optional[str] = None
    file_size: Optional[str] = None
    mime_type: Optional[str] = None
    storage_provider: Optional[str] = None
    storage_path: Optional[str] = None
    checksum: Optional[str] = None
    download_method: Optional[str] = None
    download_available: bool = False
    preview_available: bool = False
    shapefile_components: List[str] = Field(default_factory=list)

    # E. GIS Metadata (applicable fields only)
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    geometry_type: Optional[str] = None
    spatial_resolution: Optional[str] = None
    raster_bands: Optional[int] = None
    pixel_size: Optional[str] = None
    nodata_value: Optional[str] = None
    data_scale: Optional[str] = None
    map_sheet_number: Optional[str] = None
    map_scale: Optional[str] = None
    map_series: Optional[str] = None
    projection: Optional[str] = None

    # F. Publication Information
    publication_date: Optional[str] = None
    data_collection_date: Optional[str] = None
    edition: Optional[str] = None
    version: Optional[str] = "1.0"
    update_frequency: Optional[str] = None
    next_expected_update: Optional[str] = None
    publisher: Optional[str] = None
    issuing_department: Optional[str] = None
    source_updated_at: Optional[str] = None

    # G. Licensing & Legal Information
    licence: str = Field(default="Licence information not verified.", min_length=2, max_length=250)
    licence_url: Optional[HttpUrl] = None
    usage_permissions: Optional[str] = None
    commercial_use_allowed: Optional[bool] = None
    redistribution_allowed: Optional[bool] = None
    attribution_required: bool = True
    copyright_owner: Optional[str] = None
    terms_and_conditions: Optional[str] = None
    access_restrictions: Optional[str] = None

    featured: bool = False


class CatalogueResourceCreate(CatalogueResourceBase):
    pass


class CatalogueResourceUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=300)
    description: Optional[str] = Field(default=None, min_length=5, max_length=4000)
    short_description: Optional[str] = None
    category: Optional[ResourceCategory] = None
    subcategory: Optional[str] = None
    tags: Optional[List[str]] = None
    state: Optional[str] = None
    district: Optional[str] = None
    state_or_region: Optional[str] = None
    geographic_coverage: Optional[str] = None
    download_url: Optional[HttpUrl] = None
    download_origin: Optional[DownloadOrigin] = None
    download_available: Optional[bool] = None
    preview_available: Optional[bool] = None
    file_format: Optional[ResourceFormat] = None
    available_formats: Optional[List[ResourceFormat]] = None
    file_size: Optional[str] = None
    licence: Optional[str] = None
    licence_url: Optional[HttpUrl] = None
    attribution_required: Optional[bool] = None
    commercial_use_allowed: Optional[bool] = None
    redistribution_allowed: Optional[bool] = None
    spatial_bounds: Optional[SpatialBounds] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    map_sheet_number: Optional[str] = None
    map_scale: Optional[str] = None
    publication_date: Optional[str] = None
    version: Optional[str] = None
    resource_status: Optional[ResourceStatus] = None
    verification_status: Optional[VerificationStatus] = None
    verification_notes: Optional[str] = None
    featured: Optional[bool] = None
    update_description: Optional[str] = None


class CatalogueResource(CatalogueResourceBase):
    id: str
    verification_status: VerificationStatus = VerificationStatus.PENDING
    verification_method: Optional[str] = None
    verified_by: Optional[str] = None
    last_verified_at: Optional[str] = None
    verification_notes: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class ResourceUpdateRecord(BaseModel):
    update_id: str
    resource_id: str
    previous_version: str
    current_version: str
    updated_fields: List[str]
    update_description: str
    updated_by: str
    updated_at: str
    verification_status: VerificationStatus
