from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, HttpUrl

MAP_CATEGORIES = [
    {"id": "administrative", "name": "Administrative Maps"},
    {"id": "infrastructure", "name": "Infrastructure Maps"},
    {"id": "forest_environment", "name": "Forest and Environment Maps"},
    {"id": "satellite_rs", "name": "Satellite and Remote Sensing Maps"},
    {"id": "topographic", "name": "Topographic Maps"},
    {"id": "water_natural", "name": "Water and Natural Resource Maps"},
    {"id": "project_planning", "name": "Project and Planning Maps"},
]


class MapAccessType(str, Enum):
    OFFICIAL_DOWNLOAD = "official_download"
    AUTHORIZED_HOSTED = "authorized_hosted"
    OFFICIAL_EXTERNAL = "official_external"
    MAP_SERVICE = "map_service"
    METADATA_ONLY = "metadata_only"
    RESTRICTED = "restricted"


class MapLayerConfig(BaseModel):
    resource_id: Optional[str] = None
    layer_name: str
    layer_type: str = "geojson"  # geojson | wms | wmts | raster
    service_url: Optional[str] = None
    visible: bool = True
    order: int = 0
    classification_method: Optional[str] = None  # unique_values | graduated | equal_interval | quantile | natural_breaks
    attribution: Optional[str] = None


class MapLayoutConfig(BaseModel):
    page_size: str = Field(default="A4", pattern="^(A4|A3|A2|A1|A0|Custom)$")
    orientation: str = Field(default="landscape", pattern="^(portrait|landscape)$")
    title: Optional[str] = None
    subtitle: Optional[str] = None
    show_legend: bool = True
    show_scale_bar: bool = True
    show_north_arrow: bool = True
    show_coordinate_grid: bool = True
    show_attribution: bool = True
    notes: Optional[str] = None
    layout_version: str = "1.0"


class MapBase(BaseModel):
    title: str = Field(..., min_length=3, max_length=300)
    description: str = Field(..., min_length=5, max_length=4000)
    map_category: str = "administrative"
    map_type: str = "Thematic Map"
    keywords: List[str] = Field(default_factory=list)
    thumbnail_path: Optional[str] = None

    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = Field(default=None, min_length=4, max_length=4)
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    map_scale: Optional[str] = None

    source_resource_ids: List[str] = Field(default_factory=list)
    layers: List[MapLayerConfig] = Field(default_factory=list)
    layout_configuration: Optional[MapLayoutConfig] = None
    preview_geojson: Optional[Dict[str, Any]] = None

    source_id: str = "src-soi"
    source_agency: str = "Survey of India"
    official_source_url: HttpUrl
    authorized_download_url: Optional[HttpUrl] = None
    available_formats: List[str] = Field(default_factory=list)
    file_size: Optional[str] = None
    publication_date: Optional[str] = None

    licence: str = "Licence information not verified."
    attribution: str = "ViBa Nexus / Official Agency"
    access_type: MapAccessType = MapAccessType.OFFICIAL_EXTERNAL
    access_restrictions: Optional[str] = None
    preview_available: bool = False
    download_available: bool = False
    featured: bool = False


class MapCreate(MapBase):
    pass


class MapUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    map_category: Optional[str] = None
    map_type: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    crs: Optional[str] = None
    epsg_code: Optional[str] = None
    map_scale: Optional[str] = None
    layers: Optional[List[MapLayerConfig]] = None
    layout_configuration: Optional[MapLayoutConfig] = None
    licence: Optional[str] = None
    access_type: Optional[MapAccessType] = None
    preview_available: Optional[bool] = None
    download_available: Optional[bool] = None
    authorized_download_url: Optional[HttpUrl] = None
    featured: Optional[bool] = None


class MapRecord(MapBase):
    map_id: str
    resource_id: str
    verification_status: str = "pending_verification"
    publication_status: str = "draft"
    availability_status: str = "unavailable"
    created_by: Optional[str] = None
    created_at: str
    updated_at: str


class MapExportRequest(BaseModel):
    export_format: str = Field(default="PDF", pattern="^(PDF|PNG|JPEG|GEOTIFF|GEOPDF)$")
    page_size: str = Field(default="A4", pattern="^(A4|A3|A2|A1|A0|Custom)$")
    orientation: str = Field(default="landscape", pattern="^(portrait|landscape)$")
    dpi: int = Field(default=150, ge=72, le=600)
    crs: Optional[str] = "EPSG:4326"


class MapExportRecord(BaseModel):
    export_id: str
    map_id: str
    user_id: str
    export_format: str
    page_size: str
    orientation: str
    dpi: int
    crs: Optional[str] = None
    status: str  # pending | processing | completed | failed | expired
    message: Optional[str] = None
    file_path: Optional[str] = None
    file_size: Optional[int] = None
    checksum_sha256: Optional[str] = None
    created_at: str
