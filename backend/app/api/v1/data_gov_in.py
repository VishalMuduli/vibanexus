from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.core.security import require_admin, require_super_admin
from app.models.common import PaginatedResponse
from app.models.data_gov_in import (
    BulkImportRequest,
    BulkImportResult,
    DataGovInDashboardStats,
    DataGovInDatasetCreate,
    DataGovInDatasetRecord,
    DataGovInDatasetUpdate,
    DataGovInVersionRecord,
    DatasetPreviewResponse,
)
from app.services.data_gov_in_service import data_gov_in_service

public_router = APIRouter(prefix="/data-gov-in", tags=["Data.gov.in Open Data"])
admin_router = APIRouter(
    prefix="/admin/data-gov-in",
    tags=["Admin Data.gov.in Open Data"],
    dependencies=[Depends(require_admin)],
)


# ------------------------------------------------------------------
# Public Endpoints (Published & Verified Only)
# ------------------------------------------------------------------
@public_router.get("/datasets", response_model=PaginatedResponse[DataGovInDatasetRecord])
def public_list_datasets(
    q: Optional[str] = None,
    category: Optional[str] = None,
    department: Optional[str] = None,
    state: Optional[str] = None,
    file_format: Optional[str] = None,
    publication_year: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedResponse[DataGovInDatasetRecord]:
    return data_gov_in_service.list_datasets(
        q=q,
        category=category,
        department=department,
        state=state,
        file_format=file_format,
        publication_year=publication_year,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/search", response_model=PaginatedResponse[DataGovInDatasetRecord])
def public_search_datasets(
    q: Optional[str] = None,
    category: Optional[str] = None,
    department: Optional[str] = None,
    state: Optional[str] = None,
    file_format: Optional[str] = None,
    publication_year: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedResponse[DataGovInDatasetRecord]:
    return data_gov_in_service.list_datasets(
        q=q,
        category=category,
        department=department,
        state=state,
        file_format=file_format,
        publication_year=publication_year,
        public_only=True,
        page=page,
        page_size=page_size,
    )


@public_router.get("/datasets/{dataset_id}", response_model=DataGovInDatasetRecord)
def public_get_dataset(dataset_id: str) -> DataGovInDatasetRecord:
    return data_gov_in_service.get_dataset(dataset_id, public_only=True)


@public_router.get("/datasets/{dataset_id}/preview", response_model=DatasetPreviewResponse)
def public_preview_dataset(dataset_id: str) -> DatasetPreviewResponse:
    return data_gov_in_service.get_preview(dataset_id, public_only=True)


@public_router.get("/datasets/{dataset_id}/versions", response_model=List[DataGovInVersionRecord])
def public_dataset_versions(dataset_id: str) -> List[DataGovInVersionRecord]:
    data_gov_in_service.get_dataset(dataset_id, public_only=True)
    return data_gov_in_service.list_versions(dataset_id)


@public_router.get("/categories", response_model=List[str])
def public_list_categories() -> List[str]:
    return data_gov_in_service.list_categories()


@public_router.get("/departments", response_model=List[str])
def public_list_departments() -> List[str]:
    return data_gov_in_service.list_departments(public_only=True)


# ------------------------------------------------------------------
# Admin Endpoints
# ------------------------------------------------------------------
@admin_router.get("/stats", response_model=DataGovInDashboardStats)
def admin_dashboard_stats() -> DataGovInDashboardStats:
    return data_gov_in_service.get_dashboard_stats()


@admin_router.get("/datasets", response_model=PaginatedResponse[DataGovInDatasetRecord])
def admin_list_datasets(
    q: Optional[str] = None,
    category: Optional[str] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> PaginatedResponse[DataGovInDatasetRecord]:
    return data_gov_in_service.list_datasets(
        q=q, category=category, public_only=False, page=page, page_size=page_size
    )


@admin_router.post("/datasets", response_model=DataGovInDatasetRecord, status_code=status.HTTP_201_CREATED)
def admin_create_dataset(
    payload: DataGovInDatasetCreate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.create_dataset(payload, str(current_user.get("uid", "admin")))


@admin_router.get("/datasets/{dataset_id}", response_model=DataGovInDatasetRecord)
def admin_get_dataset(dataset_id: str) -> DataGovInDatasetRecord:
    return data_gov_in_service.get_dataset(dataset_id, public_only=False)


@admin_router.put("/datasets/{dataset_id}", response_model=DataGovInDatasetRecord)
def admin_update_dataset(
    dataset_id: str,
    payload: DataGovInDatasetUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.update_dataset(dataset_id, payload, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{dataset_id}/update", response_model=DataGovInDatasetRecord)
def admin_post_update_dataset(
    dataset_id: str,
    payload: DataGovInDatasetUpdate,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.update_dataset(dataset_id, payload, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{dataset_id}/upload", response_model=DataGovInDatasetRecord)
async def admin_upload_dataset_file(
    dataset_id: str,
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(require_admin),
) -> DataGovInDatasetRecord:
    return await data_gov_in_service.upload_dataset_file(
        dataset_id, file, str(current_user.get("uid", "admin"))
    )


@admin_router.post("/datasets/{dataset_id}/verify", response_model=DataGovInDatasetRecord)
def admin_verify_dataset(
    dataset_id: str,
    notes: str = Query(default="Verified by administrator."),
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.verify_dataset(dataset_id, str(current_user.get("uid", "admin")), notes=notes)


@admin_router.post("/datasets/{dataset_id}/publish", response_model=DataGovInDatasetRecord)
def admin_publish_dataset(
    dataset_id: str,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.publish_dataset(dataset_id, str(current_user.get("uid", "admin")))


@admin_router.post("/datasets/{dataset_id}/archive", response_model=DataGovInDatasetRecord)
def admin_archive_dataset(
    dataset_id: str,
    current_user: Dict[str, Any] = Depends(require_super_admin),
) -> DataGovInDatasetRecord:
    return data_gov_in_service.archive_dataset(dataset_id, str(current_user.get("uid", "admin")))


@admin_router.post("/categories", response_model=List[str])
def admin_add_category(name: str = Query(...)) -> List[str]:
    return data_gov_in_service.add_category(name)


@admin_router.post("/bulk-import", response_model=BulkImportResult)
def admin_bulk_import(
    payload: BulkImportRequest,
    current_user: Dict[str, Any] = Depends(require_admin),
) -> BulkImportResult:
    return data_gov_in_service.bulk_import(payload, str(current_user.get("uid", "admin")))


@admin_router.get("/import-history", response_model=List[BulkImportResult])
def admin_import_history() -> List[BulkImportResult]:
    return data_gov_in_service.list_import_history()


@admin_router.get("/datasets/{dataset_id}/versions", response_model=List[DataGovInVersionRecord])
def admin_dataset_versions(dataset_id: str) -> List[DataGovInVersionRecord]:
    return data_gov_in_service.list_versions(dataset_id)
