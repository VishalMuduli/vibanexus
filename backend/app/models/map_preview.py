from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class MapPreviewStyle(BaseModel):
    fill_color: str = "#0F9D92"
    outline_color: str = "#173B65"
    outline_width: float = 2.0
    point_radius: float = 6.0
    opacity: float = 0.25


class MapPreviewGlobalSettings(BaseModel):
    default_crs: str = "EPSG:4326"
    default_center: List[float] = Field(default_factory=lambda: [22.5, 79.0])
    default_zoom: int = 5
    max_preview_file_mb: int = 50
    max_features_per_response: int = 1000
    supported_formats: List[str] = Field(
        default_factory=lambda: ["GEOJSON", "KML", "KMZ", "SHP", "GPKG", "GEOTIFF", "TIFF", "DEM", "WMS", "WMTS"]
    )
    public_preview_enabled: bool = True
    export_enabled: bool = True
    cache_enabled: bool = True


class MapPreviewMetadata(BaseModel):
    preview_id: str
    resource_id: str
    title: str
    preview_type: str = "vector"  # vector | raster | wms | unavailable
    file_format: str
    source_crs: Optional[str] = None
    display_crs: str = "EPSG:4326"
    geometry_type: Optional[str] = None
    feature_count: Optional[int] = None
    geographic_extent: Optional[List[float]] = None
    raster_metadata: Optional[Dict[str, Any]] = None
    layers: List[Dict[str, Any]] = Field(default_factory=list)
    default_style: MapPreviewStyle = Field(default_factory=MapPreviewStyle)
    source_name: str
    licence: str
    attribution: Optional[str] = None
    preview_available: bool = False
    preview_status: str = "unavailable"
    message: str = ""
    generated_at: Optional[str] = None
    updated_at: str


class MapPreviewBundle(BaseModel):
    metadata: MapPreviewMetadata
    geojson: Optional[Dict[str, Any]] = None
    attributes_sample: List[Dict[str, Any]] = Field(default_factory=list)
    attribute_fields: List[str] = Field(default_factory=list)
