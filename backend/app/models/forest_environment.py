from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class EnvironmentCategory(str, Enum):
    FOREST_BOUNDARIES = "forest_boundaries"
    FOREST_COVER = "forest_cover"
    LULC = "lulc"
    PROTECTED_AREAS = "protected_areas"
    WILDLIFE_BIODIVERSITY = "wildlife_biodiversity"
    ENVIRONMENTAL_DATA = "environmental_data"
    WATER_WETLANDS = "water_wetlands"
    COASTAL_MANGROVE = "coastal_mangrove"
    SOIL_TERRAIN = "soil_terrain"
    FOREST_ADMIN_BOUNDARIES = "forest_admin_boundaries"
    OTHER_ENVIRONMENTAL = "other_environmental"


class BoundaryLegalStatus(str, Enum):
    NOTIFIED_LEGAL = "notified_legal_boundary"
    GENERALIZED_DISPLAY = "generalized_display_boundary"
    APPROXIMATE_MAPPED = "approximate_mapped_area"
    UNVERIFIED = "unverified_boundary"


FOREST_ENV_CATEGORY_LABELS: Dict[str, str] = {
    "forest_boundaries": "Forest Boundaries",
    "forest_cover": "Forest Cover & Density",
    "lulc": "Land Use / Land Cover",
    "protected_areas": "Protected Areas",
    "wildlife_biodiversity": "Wildlife & Biodiversity",
    "environmental_data": "Environmental Monitoring",
    "water_wetlands": "Water Bodies & Wetlands",
    "coastal_mangrove": "Coastal & Mangrove Areas",
    "soil_terrain": "Soil & Terrain",
    "forest_admin_boundaries": "Forest Administrative Boundaries",
    "other_environmental": "Other Environmental Resources",
}


class ForestEnvDatasetCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str = Field(..., min_length=2)
    environment_category: EnvironmentCategory = EnvironmentCategory.FOREST_BOUNDARIES
    subcategory: Optional[str] = None
    forest_type: Optional[str] = None
    protected_area_category: Optional[str] = None
    boundary_legal_status: Optional[BoundaryLegalStatus] = None
    department: str
    organization: Optional[str] = None
    source_name: str
    official_source_website: str
    source_url: str
    original_download_url: Optional[str] = None
    publication_date: Optional[str] = None
    last_updated: Optional[str] = None
    licence: str = "Licence information not verified."
    attribution: Optional[str] = None
    verification_notes: Optional[str] = None
    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    forest_division: Optional[str] = None
    forest_range: Optional[str] = None
    forest_beat: Optional[str] = None
    tehsil_or_block: Optional[str] = None
    village: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    crs: Optional[str] = "EPSG:4326"
    file_format: str = "GEOJSON"
    geometry_type: Optional[str] = None
    raster_or_vector: str = "vector"  # vector | raster | document | tabular
    spatial_resolution: Optional[str] = None
    scale: Optional[str] = None
    nodata_value: Optional[str] = None
    reference_year: Optional[str] = None
    classification_system: Optional[str] = None
    official_identifier: Optional[str] = None
    notification_reference: Optional[str] = None
    notification_date: Optional[str] = None
    related_document_ids: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    submit_for_verification: bool = False


class ForestEnvDatasetUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    environment_category: Optional[EnvironmentCategory] = None
    subcategory: Optional[str] = None
    forest_type: Optional[str] = None
    protected_area_category: Optional[str] = None
    boundary_legal_status: Optional[BoundaryLegalStatus] = None
    department: Optional[str] = None
    source_url: Optional[str] = None
    original_download_url: Optional[str] = None
    licence: Optional[str] = None
    attribution: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    forest_division: Optional[str] = None
    forest_range: Optional[str] = None
    forest_beat: Optional[str] = None
    reference_year: Optional[str] = None
    classification_system: Optional[str] = None
    spatial_resolution: Optional[str] = None
    crs: Optional[str] = None
    notification_reference: Optional[str] = None
    notification_date: Optional[str] = None
    related_document_ids: Optional[List[str]] = None
    verification_notes: Optional[str] = None
    update_reason: Optional[str] = None


class ForestEnvDatasetRecord(BaseModel):
    resource_id: str
    title: str
    slug: Optional[str] = None
    description: str
    environment_category: EnvironmentCategory
    environment_category_label: str
    subcategory: Optional[str] = None
    forest_type: Optional[str] = None
    protected_area_category: Optional[str] = None
    boundary_legal_status: Optional[str] = None
    department: str
    organization: Optional[str] = None
    source_name: str
    official_source_website: str
    source_url: str
    original_download_url: Optional[str] = None
    hosted_download_url: Optional[str] = None
    storage_path: Optional[str] = None
    original_filename: Optional[str] = None
    file_format: str
    file_size: Optional[str] = None
    raster_or_vector: str = "vector"
    geometry_type: Optional[str] = None
    spatial_resolution: Optional[str] = None
    crs: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    state: Optional[str] = None
    district: Optional[str] = None
    forest_division: Optional[str] = None
    forest_range: Optional[str] = None
    forest_beat: Optional[str] = None
    geographic_coverage: Optional[str] = None
    reference_year: Optional[str] = None
    classification_system: Optional[str] = None
    official_identifier: Optional[str] = None
    notification_reference: Optional[str] = None
    notification_date: Optional[str] = None
    related_document_ids: List[str] = Field(default_factory=list)
    licence: str
    attribution: Optional[str] = None
    publication_date: Optional[str] = None
    resource_status: str
    verification_status: str
    preview_available: bool = False
    download_available: bool = False
    validation_report: Optional[Dict[str, Any]] = None
    version: Optional[str] = None
    created_at: str
    updated_at: str
    verification_notes: Optional[str] = None


class ForestEnvVersionRecord(BaseModel):
    version_id: str
    resource_id: str
    version_label: str
    original_filename: Optional[str] = None
    storage_path: Optional[str] = None
    file_size: Optional[str] = None
    uploaded_by: str
    upload_date: str
    update_description: str
    verification_status: str = "pending"


class ForestEnvDashboardStats(BaseModel):
    total_datasets: int = 0
    published_datasets: int = 0
    pending_verification: int = 0
    draft_datasets: int = 0
    forest_boundary_datasets: int = 0
    forest_cover_datasets: int = 0
    lulc_datasets: int = 0
    protected_area_datasets: int = 0
    environmental_datasets: int = 0
    uploaded_gis_files: int = 0
    outdated_datasets: int = 0
    unavailable_datasets: int = 0
