from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class GovernmentLevel(str, Enum):
    CENTRAL = "central"
    STATE = "state"
    DISTRICT = "district"
    LOCAL = "local"


class ConnectorStatus(str, Enum):
    DRAFT = "draft"
    PENDING_VERIFICATION = "pending_verification"
    VERIFIED = "verified"
    REJECTED = "rejected"
    UNAVAILABLE = "unavailable"
    RESTRICTED = "restricted"
    OUTDATED = "outdated"
    ARCHIVED = "archived"


class AccessMethodType(str, Enum):
    OFFICIAL_WEBSITE = "official_website_link"
    MANUAL_UPLOAD = "manual_file_upload"
    DIRECT_DOWNLOAD = "direct_official_download"
    REST_API = "authorized_rest_api"
    WMS = "wms"
    WMTS = "wmts"
    WFS = "wfs"
    OTHER = "other"


class DepartmentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    parent_ministry: Optional[str] = None
    government_level: GovernmentLevel = GovernmentLevel.CENTRAL
    country: str = "India"
    state: Optional[str] = None
    description: Optional[str] = None
    official_website: Optional[str] = None
    contact_info: Optional[str] = None
    logo_url: Optional[str] = None
    admin_notes: Optional[str] = None


class DepartmentUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    parent_ministry: Optional[str] = None
    government_level: Optional[GovernmentLevel] = None
    country: Optional[str] = None
    state: Optional[str] = None
    description: Optional[str] = None
    official_website: Optional[str] = None
    contact_info: Optional[str] = None
    logo_url: Optional[str] = None
    is_active: Optional[bool] = None
    status: Optional[ConnectorStatus] = None
    admin_notes: Optional[str] = None


class DepartmentRecord(DepartmentCreate):
    department_id: str
    is_active: bool = True
    status: ConnectorStatus = ConnectorStatus.DRAFT
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class WebsiteCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    department_id: Optional[str] = None
    department_name: str
    official_url: str
    category: str = "Government department"
    government_level: GovernmentLevel = GovernmentLevel.CENTRAL
    state_or_coverage: Optional[str] = None
    description: Optional[str] = None
    contact_details: Optional[str] = None
    language: str = "English"
    access_restrictions: Optional[str] = None
    admin_remarks: Optional[str] = None


class WebsiteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    department_id: Optional[str] = None
    department_name: Optional[str] = None
    official_url: Optional[str] = None
    category: Optional[str] = None
    government_level: Optional[GovernmentLevel] = None
    state_or_coverage: Optional[str] = None
    description: Optional[str] = None
    contact_details: Optional[str] = None
    language: Optional[str] = None
    access_restrictions: Optional[str] = None
    admin_remarks: Optional[str] = None
    status: Optional[ConnectorStatus] = None


class WebsiteRecord(WebsiteCreate):
    website_id: str
    status: ConnectorStatus = ConnectorStatus.DRAFT
    verification_status: str = "pending"
    is_verified: bool = False
    is_published: bool = False
    last_verified_at: Optional[str] = None
    verified_by: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class GovSourceCreate(BaseModel):
    source_name: str = Field(..., min_length=2, max_length=255)
    department_id: Optional[str] = None
    department_name: str
    government_level: GovernmentLevel = GovernmentLevel.CENTRAL
    state: Optional[str] = None
    official_website: str
    source_url: str
    download_url: Optional[str] = None
    api_endpoint: Optional[str] = None
    wms_endpoint: Optional[str] = None
    wmts_endpoint: Optional[str] = None
    wfs_endpoint: Optional[str] = None
    description: Optional[str] = None
    category: str = "gis_data"
    geographic_coverage: str = "India"
    available_resource_types: List[str] = Field(default_factory=list)
    available_formats: List[str] = Field(default_factory=list)
    access_method: AccessMethodType = AccessMethodType.OFFICIAL_WEBSITE
    authentication_required: bool = False
    licence: Optional[str] = None
    usage_restrictions: Optional[str] = None
    attribution: Optional[str] = None
    update_frequency: Optional[str] = None
    admin_notes: Optional[str] = None


class GovSourceUpdate(BaseModel):
    source_name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    department_id: Optional[str] = None
    department_name: Optional[str] = None
    government_level: Optional[GovernmentLevel] = None
    state: Optional[str] = None
    official_website: Optional[str] = None
    source_url: Optional[str] = None
    download_url: Optional[str] = None
    api_endpoint: Optional[str] = None
    wms_endpoint: Optional[str] = None
    wmts_endpoint: Optional[str] = None
    wfs_endpoint: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    geographic_coverage: Optional[str] = None
    available_resource_types: Optional[List[str]] = None
    available_formats: Optional[List[str]] = None
    access_method: Optional[AccessMethodType] = None
    authentication_required: Optional[bool] = None
    licence: Optional[str] = None
    usage_restrictions: Optional[str] = None
    attribution: Optional[str] = None
    update_frequency: Optional[str] = None
    admin_notes: Optional[str] = None
    status: Optional[ConnectorStatus] = None


class GovSourceRecord(GovSourceCreate):
    source_id: str
    status: ConnectorStatus = ConnectorStatus.DRAFT
    verification_status: str = "pending"
    is_verified: bool = False
    is_published: bool = False
    last_verified_at: Optional[str] = None
    verified_by: Optional[str] = None
    published_at: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class ApiConfigCreate(BaseModel):
    api_name: str = Field(..., min_length=2, max_length=255)
    source_id: Optional[str] = None
    department_name: str
    documentation_url: str
    base_url: str
    endpoint_path: str
    http_method: str = "GET"
    request_params: Dict[str, Any] = Field(default_factory=dict)
    required_headers: Dict[str, str] = Field(default_factory=dict)
    auth_method: str = "none"  # none | api_key_header | api_key_query | bearer
    api_key_secret: Optional[str] = None
    response_format: str = "json"  # json | geojson | xml | csv
    pagination_config: Dict[str, Any] = Field(default_factory=dict)
    rate_limit_notes: Optional[str] = None
    licence: Optional[str] = None
    approved_for_public_display: bool = False
    admin_notes: Optional[str] = None


class ApiConfigUpdate(BaseModel):
    api_name: Optional[str] = None
    department_name: Optional[str] = None
    documentation_url: Optional[str] = None
    base_url: Optional[str] = None
    endpoint_path: Optional[str] = None
    http_method: Optional[str] = None
    request_params: Optional[Dict[str, Any]] = None
    required_headers: Optional[Dict[str, str]] = None
    auth_method: Optional[str] = None
    api_key_secret: Optional[str] = None
    response_format: Optional[str] = None
    pagination_config: Optional[Dict[str, Any]] = None
    rate_limit_notes: Optional[str] = None
    licence: Optional[str] = None
    enabled: Optional[bool] = None
    approved_for_execution: Optional[bool] = None
    approved_for_public_display: Optional[bool] = None
    admin_notes: Optional[str] = None


class ApiConfigRecord(BaseModel):
    api_id: str
    api_name: str
    source_id: Optional[str] = None
    department_name: str
    documentation_url: str
    base_url: str
    endpoint_path: str
    http_method: str
    request_params: Dict[str, Any] = Field(default_factory=dict)
    required_headers: Dict[str, str] = Field(default_factory=dict)
    auth_method: str
    has_secret: bool = False
    response_format: str
    pagination_config: Dict[str, Any] = Field(default_factory=dict)
    rate_limit_notes: Optional[str] = None
    licence: Optional[str] = None
    enabled: bool = False
    approved_for_execution: bool = False
    approved_for_public_display: bool = False
    status: ConnectorStatus = ConnectorStatus.DRAFT
    last_synced_at: Optional[str] = None
    admin_notes: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class MapServiceCreate(BaseModel):
    service_name: str = Field(..., min_length=2, max_length=255)
    source_id: Optional[str] = None
    department_name: str
    official_source_url: str
    service_endpoint: str
    service_type: str = "WMS"  # WMS | WMTS | WFS | VECTOR_TILE | OTHER
    service_version: Optional[str] = "1.3.0"
    layer_identifier: str
    layer_title: Optional[str] = None
    available_crs: List[str] = Field(default_factory=lambda: ["EPSG:4326"])
    default_crs: str = "EPSG:4326"
    bbox: Optional[List[float]] = None
    attribution: Optional[str] = None
    licence: Optional[str] = None
    authentication_required: bool = False
    access_restrictions: Optional[str] = None
    description: Optional[str] = None


class MapServiceUpdate(BaseModel):
    service_name: Optional[str] = None
    department_name: Optional[str] = None
    official_source_url: Optional[str] = None
    service_endpoint: Optional[str] = None
    service_type: Optional[str] = None
    service_version: Optional[str] = None
    layer_identifier: Optional[str] = None
    layer_title: Optional[str] = None
    available_crs: Optional[List[str]] = None
    default_crs: Optional[str] = None
    bbox: Optional[List[float]] = None
    attribution: Optional[str] = None
    licence: Optional[str] = None
    authentication_required: Optional[bool] = None
    access_restrictions: Optional[str] = None
    description: Optional[str] = None
    status: Optional[ConnectorStatus] = None


class MapServiceRecord(MapServiceCreate):
    service_id: str
    status: ConnectorStatus = ConnectorStatus.DRAFT
    is_verified: bool = False
    is_published: bool = False
    capabilities_summary: Optional[Dict[str, Any]] = None
    last_checked_at: Optional[str] = None
    verified_by: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class SyncHistoryRecord(BaseModel):
    sync_id: str
    target_type: str  # api_config | manual_resource | source
    target_id: str
    source_endpoint: Optional[str] = None
    status: str  # success | failed | partial
    records_received: int = 0
    records_accepted: int = 0
    records_rejected: int = 0
    error_details: Optional[str] = None
    triggered_by: str
    started_at: str
    completed_at: str


class SourceVersionRecord(BaseModel):
    version_id: str
    target_type: str  # resource | source
    target_id: str
    previous_version: Optional[str] = None
    new_version: str
    change_summary: str
    updated_by: str
    created_at: str


class ConnectorDashboardStats(BaseModel):
    total_departments: int = 0
    total_websites: int = 0
    total_sources: int = 0
    total_api_configs: int = 0
    total_map_services: int = 0
    total_manual_resources: int = 0
    pending_verification_count: int = 0
    published_resources_count: int = 0
    unavailable_or_outdated_count: int = 0
    recent_sync_count: int = 0


class SourceCategoryCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    description: Optional[str] = None
    is_active: bool = True


class SourceCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    description: Optional[str] = None
    is_active: Optional[bool] = None


class SourceCategoryRecord(SourceCategoryCreate):
    category_id: str
    created_at: str
    updated_at: str


class SourceUrlCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    url: str
    url_type: str = "Main Official Website"
    description: Optional[str] = None
    is_active: bool = True


class SourceUrlUpdate(BaseModel):
    title: Optional[str] = None
    url: Optional[str] = None
    url_type: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None
    verification_status: Optional[str] = None
    verification_notes: Optional[str] = None


class SourceUrlRecord(SourceUrlCreate):
    url_id: str
    source_id: str
    verification_status: str = "pending"
    verification_notes: Optional[str] = None
    last_checked_at: Optional[str] = None
    created_at: str


class SourceVerificationRequest(BaseModel):
    decision: str = "verified"  # verified | rejected | requires_reverification
    evidence_notes: str = "Verified official source ownership and website."
    rejection_reason: Optional[str] = None


class SourceVerificationRecord(BaseModel):
    verification_id: str
    source_id: str
    decision: str
    reviewer_id: str
    evidence_notes: str
    rejection_reason: Optional[str] = None
    verified_at: str


class SourceStatusPatch(BaseModel):
    status: ConnectorStatus
    reason: Optional[str] = None
