from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.core.security import require_admin
from app.models.administrative_boundary import (
    AdministrativeLevel,
    BoundaryCreate,
    BoundaryHierarchyResponse,
    BoundaryImportRequest,
    BoundaryImportResult,
    BoundaryRecord,
    BoundarySummary,
    BoundaryUpdate,
    CoordinateLookupResponse,
)
from app.models.common import PaginatedResponse
from app.services.india_gis_service import india_gis_service
from app.services.source_service import source_service

public_router = APIRouter(prefix="/india-gis", tags=["India GIS Explorer"])
admin_router = APIRouter(
    prefix="/admin/administrative-boundaries",
    tags=["Admin Administrative Boundaries"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("/states", response_model=PaginatedResponse[BoundarySummary])
def list_states(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[AdministrativeLevel.STATE.value, AdministrativeLevel.UNION_TERRITORY.value],
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/states/{state_id}", response_model=BoundaryRecord)
def get_state(state_id: str) -> BoundaryRecord:
    return india_gis_service.get_boundary(state_id, public_only=True)


@public_router.get("/districts", response_model=PaginatedResponse[BoundarySummary])
def list_districts(
    state: Optional[str] = None,
    parent_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[AdministrativeLevel.DISTRICT.value],
        parent_id=parent_id,
        state_name=state,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/districts/{district_id}", response_model=BoundaryRecord)
def get_district(district_id: str) -> BoundaryRecord:
    return india_gis_service.get_boundary(district_id, public_only=True)


@public_router.get("/sub-districts", response_model=PaginatedResponse[BoundarySummary])
def list_sub_districts(
    state: Optional[str] = None,
    district: Optional[str] = None,
    parent_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[
            AdministrativeLevel.SUB_DISTRICT.value,
            AdministrativeLevel.TEHSIL.value,
            AdministrativeLevel.TALUK.value,
            AdministrativeLevel.TAHASIL.value,
        ],
        parent_id=parent_id,
        state_name=state,
        district_name=district,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/blocks", response_model=PaginatedResponse[BoundarySummary])
def list_blocks(
    state: Optional[str] = None,
    district: Optional[str] = None,
    parent_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[AdministrativeLevel.BLOCK.value],
        parent_id=parent_id,
        state_name=state,
        district_name=district,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/villages", response_model=PaginatedResponse[BoundarySummary])
def list_villages(
    state: Optional[str] = None,
    district: Optional[str] = None,
    parent_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[AdministrativeLevel.VILLAGE.value, AdministrativeLevel.GRAM_PANCHAYAT.value],
        parent_id=parent_id,
        state_name=state,
        district_name=district,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/local-bodies", response_model=PaginatedResponse[BoundarySummary])
def list_local_bodies(
    state: Optional[str] = None,
    district: Optional[str] = None,
    parent_id: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[
            AdministrativeLevel.MUNICIPAL_CORPORATION.value,
            AdministrativeLevel.MUNICIPALITY.value,
            AdministrativeLevel.NAC.value,
            AdministrativeLevel.CENSUS_TOWN.value,
            AdministrativeLevel.ULB.value,
        ],
        parent_id=parent_id,
        state_name=state,
        district_name=district,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/search", response_model=PaginatedResponse[BoundarySummary])
def search_boundaries(
    q: Optional[str] = None,
    level: Optional[str] = None,
    state: Optional[str] = None,
    district: Optional[str] = None,
    pin_code: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.search_boundaries(
        q=q,
        level=level,
        state_name=state,
        district_name=district,
        pin_code=pin_code,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/boundaries/{boundary_id}", response_model=BoundaryRecord)
def get_boundary(boundary_id: str) -> BoundaryRecord:
    return india_gis_service.get_boundary(boundary_id, public_only=True)


@public_router.get("/hierarchy/{boundary_id}", response_model=BoundaryHierarchyResponse)
def get_hierarchy(boundary_id: str) -> BoundaryHierarchyResponse:
    return india_gis_service.get_hierarchy(boundary_id, public_only=True)


@public_router.get("/lookup", response_model=CoordinateLookupResponse)
def lookup_coordinates(
    lat: float = Query(..., description="Latitude in decimal degrees (WGS84)"),
    lon: float = Query(..., description="Longitude in decimal degrees (WGS84)"),
) -> CoordinateLookupResponse:
    return india_gis_service.lookup_coordinates(lat, lon, public_only=True)


@public_router.get("/layers")
def list_available_layers() -> List[Dict[str, Any]]:
    return india_gis_service.get_available_layers(public_only=True)


@public_router.get("/sources")
def list_boundary_sources() -> List[Dict[str, Any]]:
    sources = source_service.list_sources(active_only=True)
    return [s.model_dump() for s in sources]


@public_router.get("/resources")
def list_area_resources(
    state: Optional[str] = None,
    district: Optional[str] = None,
    q: Optional[str] = None,
    category: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
) -> Dict[str, Any]:
    return india_gis_service.get_area_resources(
        state=state,
        district=district,
        q=q,
        category=category,
        page=page,
        page_size=page_size,
    )


@admin_router.get("", response_model=PaginatedResponse[BoundarySummary])
def admin_list_boundaries(
    level: Optional[str] = None,
    state: Optional[str] = None,
    district: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> PaginatedResponse[BoundarySummary]:
    return india_gis_service.list_boundaries(
        levels=[level] if level else None,
        state_name=state,
        district_name=district,
        status_filter=status_filter,
        public_only=False,
        page=page,
        page_size=page_size,
    )


@admin_router.post("", response_model=BoundaryRecord, status_code=status.HTTP_201_CREATED)
def admin_create_boundary(
    payload: BoundaryCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> BoundaryRecord:
    return india_gis_service.create_boundary(payload, str(current_user.get("uid", "admin")))


@admin_router.post("/import", response_model=BoundaryImportResult)
def admin_import_boundaries(
    payload: BoundaryImportRequest,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> BoundaryImportResult:
    return india_gis_service.import_boundaries(payload, str(current_user.get("uid", "admin")))


@admin_router.get("/{boundary_id}", response_model=BoundaryRecord)
def admin_get_boundary(boundary_id: str) -> BoundaryRecord:
    return india_gis_service.get_boundary(boundary_id, public_only=False)


@admin_router.put("/{boundary_id}", response_model=BoundaryRecord)
def admin_update_boundary(boundary_id: str, payload: BoundaryUpdate) -> BoundaryRecord:
    return india_gis_service.update_boundary(boundary_id, payload)


@admin_router.post("/{boundary_id}/validate", response_model=BoundaryRecord)
def admin_validate_boundary(boundary_id: str) -> BoundaryRecord:
    return india_gis_service.validate_boundary(boundary_id)


@admin_router.post("/{boundary_id}/verify", response_model=BoundaryRecord)
def admin_verify_boundary(
    boundary_id: str,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> BoundaryRecord:
    return india_gis_service.verify_boundary(boundary_id, str(current_user.get("uid", "admin")))


@admin_router.post("/{boundary_id}/publish", response_model=BoundaryRecord)
def admin_publish_boundary(boundary_id: str) -> BoundaryRecord:
    return india_gis_service.publish_boundary(boundary_id)


@admin_router.post("/{boundary_id}/archive", response_model=BoundaryRecord)
def admin_archive_boundary(boundary_id: str) -> BoundaryRecord:
    return india_gis_service.archive_boundary(boundary_id)
