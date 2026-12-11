from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class GISEngineCapabilities(BaseModel):
    supported_formats: List[str]
    libraries_available: Dict[str, bool]


class GISInspectionResult(BaseModel):
    format: str
    crs: Optional[str] = None
    feature_count: Optional[int] = None
    bounds: Optional[List[float]] = None  # [min_lon, min_lat, max_lon, max_lat]
    geometry_types: List[str] = Field(default_factory=list)
    properties_schema: Dict[str, str] = Field(default_factory=dict)
    raster_band_count: Optional[int] = None
    raster_width: Optional[int] = None
    raster_height: Optional[int] = None
    preview_geojson: Optional[Dict[str, Any]] = None
    warnings: List[str] = Field(default_factory=list)


class WMSCapabilitiesRequest(BaseModel):
    service_url: str
    service_type: str = Field(default="WMS", pattern="^(WMS|WMTS)$")


class WMSLayerSummary(BaseModel):
    name: str
    title: str
    crs: List[str] = Field(default_factory=list)
    bbox: Optional[List[float]] = None
