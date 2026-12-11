from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.core.security import require_admin, require_super_admin
from app.models.common import PaginatedResponse
from app.models.forest_environment import (
    EnvironmentCategory,
    ForestEnvDashboardStats,
    ForestEnvDatasetCreate,
    ForestEnvDatasetRecord,
    ForestEnvDatasetUpdate,
    ForestEnvVersionRecord,
)
from app.services.forest_environment_service import forest_environment_service

public_router = APIRouter(prefix="/forest-environment", tags=["Forest & Environment Library"])
admin_router = APIRouter(
    prefix="/admin/forest-environment",
    tags=["Admin Forest & Environment Library"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("/categories")
def public_list_categories() -> List[Dict[str, str]]:
    return forest_environment_service.list_categories()


@public_router.get("/states", response_model=List[str])
def public_list_states() -> List[str]:
    return forest_environment_service.list_states(public_only=True)


@public_router.get("/districts", response_model=List[str])
def public_list_districts(state: Optional[str] = None) -> List[str]:
    return forest_environment_service.list_districts(state=state, public_only=True)


@public_router.get("/datasets", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_list_datasets(
    q: Optional[str] = None,
    environment_category: Optional[str] = None,
    state: Optional[str] = None,
    district: Optional[str] = None,
    forest_division: Optional[str] = None,
    reference_year: Optional[str] = None,
    file_format: Optional[str] = None,
    department: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedResponse[ForestEnvDatasetRecord]:
    return forest_environment_service.list_datasets(
        q=q,
        environment_category=environment_category,
        state=state,
        district=district,
        forest_division=forest_division,
        reference_year=reference_year,
        file_format=file_format,
        department=department,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/search", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_search_datasets(
    q: Optional[str] = None,
    environment_category: Optional[str] = None,
    state: Optional[str] = None,
    district: Optional[str] = None,
    forest_division: Optional[str] = None,
    reference_year: Optional[str] = None,
    file_format: Optional[str] = None,
    department: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedResponse[ForestEnvDatasetRecord]:
    return forest_environment_service.list_datasets(
        q=q,
        environment_category=environment_category,
        state=state,
        district=district,
        forest_division=forest_division,
        reference_year=reference_year,
        file_format=file_format,
        department=department,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/forest-boundaries", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_forest_boundaries(state: Optional[str] = None, page: int = 1, page_size: int = 20):
    return forest_environment_service.list_datasets(
        environment_category=EnvironmentCategory.FOREST_BOUNDARIES.value,
        state=state,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/forest-cover", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_forest_cover(state: Optional[str] = None, page: int = 1, page_size: int = 20):
    return forest_environment_service.list_datasets(
        environment_category=EnvironmentCategory.FOREST_COVER.value,
        state=state,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/lulc", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_lulc(state: Optional[str] = None, page: int = 1, page_size: int = 20):
    return forest_environment_service.list_datasets(
        environment_category=EnvironmentCategory.LULC.value,
        state=state,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/protected-areas", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def public_protected_areas(state: Optional[str] = None, page: int = 1, page_size: int = 20):
    return forest_environment_service.list_datasets(
        environment_category=EnvironmentCategory.PROTECTED_AREAS.value,
        state=state,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/datasets/{resource_id}", response_model=ForestEnvDatasetRecord)
def public_get_dataset(resource_id: str) -> ForestEnvDatasetRecord:
    return forest_environment_service.get_dataset(resource_id, public_only=True)


@public_router.get("/datasets/{resource_id}/preview")
def public_preview_dataset(resource_id: str) -> Dict[str, Any]:
    return forest_environment_service.get_preview(resource_id, public_only=True)


@public_router.get("/datasets/{resource_id}/versions", response_model=List[ForestEnvVersionRecord])
def public_dataset_versions(resource_id: str) -> List[ForestEnvVersionRecord]:
    forest_environment_service.get_dataset(resource_id, public_only=True)
    return forest_environment_service.list_versions(resource_id)


# ------------------------------------------------------------------
# Admin Endpoints
# ------------------------------------------------------------------
@admin_router.get("/stats", response_model=ForestEnvDashboardStats)
def admin_stats() -> ForestEnvDashboardStats:
    return forest_environment_service.get_dashboard_stats()


@admin_router.get("/datasets", response_model=PaginatedResponse[ForestEnvDatasetRecord])
def admin_list_datasets(
    q: Optional[str] = None,
    environment_category: Optional[str] = None,
    state: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> PaginatedResponse[ForestEnvDatasetRecord]:
    return forest_environment_service.list_datasets(
        q=q,
        environment_category=environment_category,
        state=state,
        public_only=False,
        page=page,
        page_size=page_size,
    )


@admin_router.post("/datasets", response_model=ForestEnvDatasetRecord, status_code=status.HTTP_201_CREATED)
def admin_create_dataset(
    payload: ForestEnvDatasetCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.create_dataset(payload, str(current_user.get("uid", "admin")))


@admin_router.get("/datasets/{resource_id}", response_model=ForestEnvDatasetRecord)
def admin_get_dataset(resource_id: str) -> ForestEnvDatasetRecord:
    return forest_environment_service.get_dataset(resource_id, public_only=False)


@admin_router.put("/datasets/{resource_id}", response_model=ForestEnvDatasetRecord)
def admin_update_dataset(
    resource_id: str,
    payload: ForestEnvDatasetUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.update_dataset(resource_id, payload, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{resource_id}/update", response_model=ForestEnvDatasetRecord)
def admin_post_update_dataset(
    resource_id: str,
    payload: ForestEnvDatasetUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.update_dataset(resource_id, payload, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{resource_id}/upload", response_model=ForestEnvDatasetRecord)
async def admin_upload_file(
    resource_id: str,
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_admin),
) -> ForestEnvDatasetRecord:
    return await forest_environment_service.upload_dataset_file(
        resource_id, file, str(current_user.get("uid", "admin"))
    )


@admin_router.post("/datasets/{resource_id}/validate", response_model=ForestEnvDatasetRecord)
def admin_validate_dataset(resource_id: str) -> ForestEnvDatasetRecord:
    return forest_environment_service.validate_dataset(resource_id)


@admin_router.post("/datasets/{resource_id}/verify", response_model=ForestEnvDatasetRecord)
def admin_verify_dataset(
    resource_id: str,
    notes: str = Query(default="Verified by administrator."),
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.verify_dataset(resource_id, str(current_user.get("uid", "admin")), notes=notes)


@admin_router.post("/datasets/{resource_id}/publish", response_model=ForestEnvDatasetRecord)
def admin_publish_dataset(
    resource_id: str,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.publish_dataset(resource_id, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{resource_id}/archive", response_model=ForestEnvDatasetRecord)
def admin_archive_dataset(
    resource_id: str,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> ForestEnvDatasetRecord:
    return forest_environment_service.archive_dataset(resource_id, str(current_user.get("uid", "admin")))


@admin_router.get("/datasets/{resource_id}/versions", response_model=List[ForestEnvVersionRecord])
def admin_dataset_versions(resource_id: str) -> List[ForestEnvVersionRecord]:
    return forest_environment_service.list_versions(resource_id)
