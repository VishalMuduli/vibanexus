from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


DATA_GOV_IN_CATEGORIES: List[str] = [
    "Agriculture",
    "Environment",
    "Forest and Wildlife",
    "Geography and GIS",
    "Land and Revenue",
    "Census and Demographics",
    "Population",
    "Infrastructure",
    "Transport",
    "Roads and Highways",
    "Water Resources",
    "Education",
    "Health",
    "Economy and Finance",
    "Energy",
    "Industry",
    "Urban Development",
    "Rural Development",
    "Disaster Management",
    "Climate and Weather",
    "Government Administration",
    "Other Government Data",
]


class DataGovInDatasetCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str = Field(..., min_length=2)
    dataset_category: str = "Other Government Data"
    subcategory: Optional[str] = None
    keywords: List[str] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    official_dataset_url: str
    dataset_identifier: Optional[str] = None
    publishing_department: str
    ministry_or_organization: Optional[str] = None
    original_publication_date: Optional[str] = None
    original_update_date: Optional[str] = None
    official_download_url: Optional[str] = None
    source_attribution: Optional[str] = None
    licence: str = "Government Open Data License - India (GODL)"
    verification_notes: Optional[str] = None
    country: str = "India"
    state: Optional[str] = None
    district: Optional[str] = None
    block_or_subdistrict: Optional[str] = None
    village_or_local_area: Optional[str] = None
    geographic_coverage: Optional[str] = None
    bounding_box: Optional[List[float]] = None
    crs: Optional[str] = None
    file_format: str = "CSV"
    file_size: Optional[str] = None
    file_description: Optional[str] = None
    submit_for_verification: bool = False


class DataGovInDatasetUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    dataset_category: Optional[str] = None
    subcategory: Optional[str] = None
    keywords: Optional[List[str]] = None
    tags: Optional[List[str]] = None
    official_dataset_url: Optional[str] = None
    dataset_identifier: Optional[str] = None
    publishing_department: Optional[str] = None
    ministry_or_organization: Optional[str] = None
    original_publication_date: Optional[str] = None
    original_update_date: Optional[str] = None
    official_download_url: Optional[str] = None
    source_attribution: Optional[str] = None
    licence: Optional[str] = None
    verification_notes: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    crs: Optional[str] = None
    file_format: Optional[str] = None
    update_reason: Optional[str] = None


class DataGovInMetadata(BaseModel):
    resource_id: str
    dataset_identifier: Optional[str] = None
    official_dataset_url: str
    publishing_department: str
    ministry_or_organization: Optional[str] = None
    dataset_category: str
    original_publication_date: Optional[str] = None
    original_update_date: Optional[str] = None
    registration_date: str
    source_verification_notes: Optional[str] = None
    original_filename: Optional[str] = None
    storage_path: Optional[str] = None
    upload_date: Optional[str] = None
    is_gis_compatible: bool = False


class DataGovInDatasetRecord(BaseModel):
    dataset_id: str
    resource_id: str
    title: str
    slug: Optional[str] = None
    description: str
    dataset_category: str
    subcategory: Optional[str] = None
    publishing_department: str
    ministry_or_organization: Optional[str] = None
    dataset_identifier: Optional[str] = None
    official_dataset_url: str
    official_download_url: Optional[str] = None
    hosted_download_url: Optional[str] = None
    storage_path: Optional[str] = None
    original_filename: Optional[str] = None
    file_format: str
    file_size: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    geographic_coverage: Optional[str] = None
    crs: Optional[str] = None
    is_gis_compatible: bool = False
    licence: str
    attribution: Optional[str] = None
    original_publication_date: Optional[str] = None
    original_update_date: Optional[str] = None
    registration_date: str
    resource_status: str
    verification_status: str
    preview_available: bool = False
    download_available: bool = False
    version: Optional[str] = None
    verification_notes: Optional[str] = None


class DataGovInVersionRecord(BaseModel):
    version_id: str
    dataset_id: str
    version_label: str
    original_filename: Optional[str] = None
    storage_path: Optional[str] = None
    file_size: Optional[str] = None
    uploaded_by: str
    upload_date: str
    update_description: str
    verification_status: str = "pending"


class BulkImportRow(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    dataset_category: Optional[str] = None
    official_dataset_url: Optional[str] = None
    dataset_identifier: Optional[str] = None
    publishing_department: Optional[str] = None
    file_format: Optional[str] = None
    licence: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    original_publication_date: Optional[str] = None


class BulkImportRequest(BaseModel):
    filename: str
    rows: List[Dict[str, Any]]
    dry_run: bool = True
    submit_for_verification: bool = False


class BulkImportResult(BaseModel):
    import_id: str
    filename: str
    dry_run: bool
    total_rows: int
    valid_count: int
    imported_count: int
    rejected_count: int
    errors: List[str] = Field(default_factory=list)
    preview_rows: List[Dict[str, Any]] = Field(default_factory=list)
    created_dataset_ids: List[str] = Field(default_factory=list)
    created_at: str


class DataGovInDashboardStats(BaseModel):
    total_datasets: int = 0
    published_datasets: int = 0
    pending_verification: int = 0
    draft_datasets: int = 0
    rejected_datasets: int = 0
    outdated_datasets: int = 0
    unavailable_datasets: int = 0
    total_uploaded_files: int = 0


class DatasetPreviewResponse(BaseModel):
    dataset_id: str
    format: str
    preview_available: bool
    columns: List[str] = Field(default_factory=list)
    rows: List[Dict[str, Any]] = Field(default_factory=list)
    json_preview: Optional[Any] = None
    message: str
