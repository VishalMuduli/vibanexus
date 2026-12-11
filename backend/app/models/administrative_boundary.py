from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AdministrativeLevel(str, Enum):
    COUNTRY = "country"
    STATE = "state"
    UNION_TERRITORY = "union_territory"
    DISTRICT = "district"
    SUB_DISTRICT = "sub_district"
    TEHSIL = "tehsil"
    TALUK = "taluk"
    TAHASIL = "tahasil"
    BLOCK = "block"
    GRAM_PANCHAYAT = "gram_panchayat"
    VILLAGE = "village"
    MUNICIPAL_CORPORATION = "municipal_corporation"
    MUNICIPALITY = "municipality"
    NAC = "nac"
    CENSUS_TOWN = "census_town"
    ULB = "ulb"


class BoundaryStatus(str, Enum):
    DRAFT = "draft"
    VALIDATED = "validated"
    VERIFIED = "verified"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class BoundaryValidationReport(BaseModel):
    is_valid: bool
    geometry_valid: bool
    has_geometry: bool
    crs: Optional[str] = None
    bbox: Optional[List[float]] = None
    centroid: Optional[List[float]] = None
    area_sq_km: Optional[float] = None
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class BoundaryBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    local_name: Optional[str] = None
    alternative_names: List[str] = Field(default_factory=list)
    level: AdministrativeLevel
    parent_id: Optional[str] = None
    country: str = "India"
    state_name: Optional[str] = None
    state_code: Optional[str] = None
    district_name: Optional[str] = None
    district_code: Optional[str] = None
    sub_district_name: Optional[str] = None
    block_name: Optional[str] = None
    gram_panchayat_name: Optional[str] = None
    official_code: Optional[str] = None
    pin_codes: List[str] = Field(default_factory=list)
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    department: Optional[str] = None
    licence: Optional[str] = None
    attribution: Optional[str] = None
    crs: Optional[str] = "EPSG:4326"
    epsg_code: Optional[int] = 4326
    version: Optional[str] = None
    publication_date: Optional[str] = None
    geometry: Optional[Dict[str, Any]] = None
    bbox: Optional[List[float]] = None
    centroid: Optional[List[float]] = None
    area_sq_km: Optional[float] = None
    notes: Optional[str] = None


class BoundaryCreate(BoundaryBase):
    pass


class BoundaryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    local_name: Optional[str] = None
    alternative_names: Optional[List[str]] = None
    level: Optional[AdministrativeLevel] = None
    parent_id: Optional[str] = None
    country: Optional[str] = None
    state_name: Optional[str] = None
    state_code: Optional[str] = None
    district_name: Optional[str] = None
    district_code: Optional[str] = None
    sub_district_name: Optional[str] = None
    block_name: Optional[str] = None
    gram_panchayat_name: Optional[str] = None
    official_code: Optional[str] = None
    pin_codes: Optional[List[str]] = None
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    department: Optional[str] = None
    licence: Optional[str] = None
    attribution: Optional[str] = None
    crs: Optional[str] = None
    epsg_code: Optional[int] = None
    version: Optional[str] = None
    publication_date: Optional[str] = None
    geometry: Optional[Dict[str, Any]] = None
    bbox: Optional[List[float]] = None
    centroid: Optional[List[float]] = None
    area_sq_km: Optional[float] = None
    notes: Optional[str] = None


class BoundarySummary(BaseModel):
    boundary_id: str
    name: str
    local_name: Optional[str] = None
    alternative_names: List[str] = Field(default_factory=list)
    level: AdministrativeLevel
    parent_id: Optional[str] = None
    country: str = "India"
    state_name: Optional[str] = None
    state_code: Optional[str] = None
    district_name: Optional[str] = None
    district_code: Optional[str] = None
    sub_district_name: Optional[str] = None
    block_name: Optional[str] = None
    gram_panchayat_name: Optional[str] = None
    official_code: Optional[str] = None
    pin_codes: List[str] = Field(default_factory=list)
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    department: Optional[str] = None
    licence: Optional[str] = None
    attribution: Optional[str] = None
    crs: Optional[str] = "EPSG:4326"
    epsg_code: Optional[int] = 4326
    version: Optional[str] = None
    publication_date: Optional[str] = None
    bbox: Optional[List[float]] = None
    centroid: Optional[List[float]] = None
    area_sq_km: Optional[float] = None
    has_geometry: bool = False
    status: BoundaryStatus = BoundaryStatus.DRAFT
    verification_status: str = "pending"
    is_verified: bool = False
    is_published: bool = False
    created_at: str
    updated_at: str
    created_by: Optional[str] = None
    verified_by: Optional[str] = None
    verified_at: Optional[str] = None
    published_at: Optional[str] = None
    notes: Optional[str] = None


class BoundaryRecord(BoundarySummary):
    geometry: Optional[Dict[str, Any]] = None
    validation_report: Optional[BoundaryValidationReport] = None


class BoundaryHierarchyResponse(BaseModel):
    boundary: BoundarySummary
    ancestors: List[BoundarySummary] = Field(default_factory=list)
    children: List[BoundarySummary] = Field(default_factory=list)


class BoundaryImportRequest(BaseModel):
    level: AdministrativeLevel
    parent_id: Optional[str] = None
    state_name: Optional[str] = None
    district_name: Optional[str] = None
    source_id: Optional[str] = None
    source_name: Optional[str] = None
    source_url: Optional[str] = None
    department: Optional[str] = None
    licence: Optional[str] = None
    attribution: Optional[str] = None
    crs: str = "EPSG:4326"
    epsg_code: int = 4326
    version: Optional[str] = None
    name_field: str = "name"
    code_field: Optional[str] = None
    geojson: Optional[Dict[str, Any]] = None
    csv_rows: Optional[List[Dict[str, Any]]] = None


class BoundaryImportResult(BaseModel):
    imported_count: int = 0
    skipped_count: int = 0
    error_count: int = 0
    boundary_ids: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class CoordinateLookupResponse(BaseModel):
    latitude: float
    longitude: float
    matches: List[BoundarySummary] = Field(default_factory=list)
    message: str
