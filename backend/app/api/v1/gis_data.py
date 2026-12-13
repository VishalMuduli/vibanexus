from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import get_optional_current_user, is_admin_user, require_admin
from app.models.common import PaginatedResponse
from app.models.gis_data import (
    GISDataAccessType,
    GISDatasetCreate,
    GISDatasetRecord,
    GISDatasetUpdate,
    GISImportResult,
    GISValidationReport,
)
from app.services.gis_data_service import gis_data_service

public_router = APIRouter(prefix="/gis-data", tags=["GIS Data Library"])
admin_router = APIRouter(
    prefix="/admin/gis-data",
    tags=["Admin GIS Data"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("", response_model=PaginatedResponse[GISDatasetRecord])
async def list_gis_datasets(
    q: Optional[str] = Query(default=None),
    subcategory: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    epsg_code: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|title|publication_date)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """List published and verified GIS datasets."""
    items, total = gis_data_service.list_datasets(
        q=q,
        subcategory=subcategory,
        file_format=file_format,
        state=state,
        district=district,
        source_id=source_id,
        epsg_code=epsg_code,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/search", response_model=PaginatedResponse[GISDatasetRecord])
async def search_gis_datasets(
    q: Optional[str] = Query(default=None),
    subcategory: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    epsg_code: Optional[str] = Query(default=None),
    lat: Optional[float] = Query(default=None),
    lon: Optional[float] = Query(default=None),
    bbox: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|title|publication_date)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Search published GIS datasets using metadata and spatial filters."""
    items, total = gis_data_service.list_datasets(
        q=q,
        subcategory=subcategory,
        file_format=file_format,
        state=state,
        district=district,
        source_id=source_id,
        epsg_code=epsg_code,
        lat=lat,
        lon=lon,
        bbox=bbox,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/{resource_id}", response_model=GISDatasetRecord)
async def get_gis_dataset(resource_id: str):
    return gis_data_service.get_dataset(resource_id, public_only=True)


@public_router.get("/{resource_id}/metadata")
async def get_gis_dataset_metadata(resource_id: str):
    rec = gis_data_service.get_dataset(resource_id, public_only=True)
    return {
        "resource_id": rec.resource_id,
        "dataset_type": rec.dataset_type,
        "file_format": rec.file_format,
        "crs": rec.crs,
        "epsg_code": rec.epsg_code,
        "bounding_box": rec.bounding_box,
        "vector_metadata": rec.vector_metadata,
        "raster_metadata": rec.raster_metadata,
    }


@public_router.get("/{resource_id}/preview")
async def get_gis_dataset_preview(
    resource_id: str,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    admin_bypass = is_admin_user(user)
    rec = gis_data_service.get_dataset(resource_id, public_only=not admin_bypass)
    if not admin_bypass and rec.access_type == GISDataAccessType.RESTRICTED:
        raise ForbiddenError("Preview is disabled for restricted datasets.")
    if not rec.preview_available:
        raise NotFoundError("GISPreview", resource_id)
    return {
        "resource_id": rec.resource_id,
        "file_format": rec.file_format,
        "bounding_box": rec.bounding_box,
        "preview_geojson": rec.preview_geojson,
        "crs": rec.epsg_code or rec.crs,
    }


@public_router.get("/{resource_id}/layers")
async def get_gis_dataset_layers(resource_id: str):
    rec = gis_data_service.get_dataset(resource_id, public_only=True)
    layers = rec.vector_metadata.layer_names if rec.vector_metadata else []
    return {"resource_id": rec.resource_id, "layers": layers}


# --- Admin Endpoints ---


@admin_router.get("", response_model=PaginatedResponse[GISDatasetRecord])
async def admin_list_gis_datasets(
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    items, total = gis_data_service.list_datasets(q=q, public_only=False, page=page, page_size=page_size)
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@admin_router.get("/{resource_id}", response_model=GISDatasetRecord)
async def admin_get_gis_dataset(resource_id: str):
    return gis_data_service.get_dataset(resource_id, public_only=False)


@admin_router.post("", response_model=GISDatasetRecord, status_code=status.HTTP_201_CREATED)
async def admin_create_gis_dataset(
    payload: GISDatasetCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return gis_data_service.create_dataset(payload, actor_uid=actor["uid"])


@admin_router.put("/{resource_id}", response_model=GISDatasetRecord)
async def admin_update_gis_dataset(resource_id: str, payload: GISDatasetUpdate):
    return gis_data_service.update_dataset(resource_id, payload)


@admin_router.post("/import", response_model=GISImportResult)
async def admin_import_gis_metadata(
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True),
    actor: Dict[str, Any] = Depends(require_admin),
):
    data = await file.read()
    return gis_data_service.import_metadata(
        filename=file.filename or "import.csv",
        raw_bytes=data,
        dry_run=dry_run,
        actor_uid=actor["uid"],
    )


@admin_router.post("/{resource_id}/validate", response_model=GISValidationReport)
async def admin_validate_gis_dataset(
    resource_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return gis_data_service.validate_dataset(resource_id, actor_uid=actor["uid"])


@admin_router.post("/{resource_id}/publish", response_model=GISDatasetRecord)
async def admin_publish_gis_dataset(resource_id: str):
    return gis_data_service.set_publish_state(resource_id, publish=True)


@admin_router.post("/{resource_id}/unpublish", response_model=GISDatasetRecord)
async def admin_unpublish_gis_dataset(resource_id: str):
    return gis_data_service.set_publish_state(resource_id, publish=False)


@admin_router.post("/{resource_id}/availability-check", response_model=GISDatasetRecord)
async def admin_check_gis_availability(resource_id: str):
    return await gis_data_service.check_availability(resource_id)
