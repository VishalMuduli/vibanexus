from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel
from app.core.exceptions import AppException, ForbiddenError, NotFoundError
from app.core.security import get_current_user, get_optional_current_user, is_admin_user, require_admin
from app.models.common import PaginatedResponse
from app.models.map_gallery import (
    MAP_CATEGORIES,
    MapAccessType,
    MapCreate,
    MapExportRecord,
    MapExportRequest,
    MapLayoutConfig,
    MapRecord,
    MapUpdate,
)
from app.services.map_gallery_service import map_gallery_service

public_router = APIRouter(prefix="/maps", tags=["Map Gallery"])
export_router = APIRouter(prefix="/exports", tags=["Map Exports"])
admin_router = APIRouter(
    prefix="/admin/maps",
    tags=["Admin Map Gallery"],
    dependencies=[Depends(require_admin)],
)


class MapVerifyRequest(BaseModel):
    status: str = "verified"
    notes: str = "Verified by administrator."


@public_router.get("", response_model=PaginatedResponse[MapRecord])
async def list_maps(
    q: Optional[str] = Query(default=None),
    map_category: Optional[str] = Query(default=None),
    map_type: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    featured_only: bool = Query(default=False),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = map_gallery_service.list_maps(
        q=q,
        map_category=map_category,
        map_type=map_type,
        state=state,
        district=district,
        source_id=source_id,
        featured_only=featured_only,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/search", response_model=PaginatedResponse[MapRecord])
async def search_maps(
    q: Optional[str] = Query(default=None),
    map_category: Optional[str] = Query(default=None),
    map_type: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = map_gallery_service.list_maps(
        q=q,
        map_category=map_category,
        map_type=map_type,
        state=state,
        district=district,
        source_id=source_id,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/categories")
async def list_map_categories():
    return MAP_CATEGORIES


@public_router.get("/{map_id}", response_model=MapRecord)
async def get_map(map_id: str):
    return map_gallery_service.get_map(map_id, public_only=True)


@public_router.get("/{map_id}/layers")
async def get_map_layers(map_id: str):
    rec = map_gallery_service.get_map(map_id, public_only=True)
    return {"map_id": rec.map_id, "layers": rec.layers}


@public_router.get("/{map_id}/preview")
async def get_map_preview(
    map_id: str,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    admin_bypass = is_admin_user(user)
    rec = map_gallery_service.get_map(map_id, public_only=not admin_bypass)
    if not admin_bypass and rec.access_type == MapAccessType.RESTRICTED:
        raise ForbiddenError("Preview is disabled for restricted maps.")
    if not rec.preview_available:
        raise NotFoundError("MapPreview", map_id)
    return {
        "map_id": rec.map_id,
        "bounding_box": rec.bounding_box,
        "preview_geojson": rec.preview_geojson,
        "layers": rec.layers,
        "crs": rec.epsg_code or rec.crs,
    }


@public_router.post("/{map_id}/export", response_model=MapExportRecord, status_code=status.HTTP_201_CREATED)
async def request_map_export(
    map_id: str,
    payload: MapExportRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    return map_gallery_service.request_export(map_id, payload, uid=user["uid"])


@export_router.get("/{export_id}", response_model=MapExportRecord)
async def get_export_status(
    export_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    is_admin = user.get("role") in ("admin", "super_admin") or user.get("admin", False)
    return map_gallery_service.get_export(export_id, uid=user["uid"], is_admin=is_admin)


@export_router.get("/{export_id}/download")
async def download_export(
    export_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    is_admin = user.get("role") in ("admin", "super_admin") or user.get("admin", False)
    rec = map_gallery_service.get_export(export_id, uid=user["uid"], is_admin=is_admin)
    if rec.status != "completed" or not rec.file_path:
        raise AppException(
            "EXPORT_NOT_READY",
            rec.message or "Export file is not completed or available for download.",
            409,
        )
    return {"export_id": rec.export_id, "file_path": rec.file_path}


# --- Admin Endpoints ---


@admin_router.get("", response_model=PaginatedResponse[MapRecord])
async def admin_list_maps(
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    items, total = map_gallery_service.list_maps(q=q, public_only=False, page=page, page_size=page_size)
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@admin_router.get("/exports", response_model=List[MapExportRecord])
async def admin_list_map_exports():
    return map_gallery_service.list_all_exports()


@admin_router.get("/{map_id}", response_model=MapRecord)
async def admin_get_map(map_id: str):
    return map_gallery_service.get_map(map_id, public_only=False)


@admin_router.post("", response_model=MapRecord, status_code=status.HTTP_201_CREATED)
async def admin_create_map(
    payload: MapCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return map_gallery_service.create_map(payload, actor_uid=actor["uid"])


@admin_router.put("/{map_id}", response_model=MapRecord)
async def admin_update_map(map_id: str, payload: MapUpdate):
    return map_gallery_service.update_map(map_id, payload)


@admin_router.post("/{map_id}/verify", response_model=MapRecord)
async def admin_verify_map(
    map_id: str,
    payload: MapVerifyRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return map_gallery_service.verify_map(map_id, payload.status, payload.notes, actor["uid"])


@admin_router.post("/{map_id}/publish", response_model=MapRecord)
async def admin_publish_map(map_id: str):
    return map_gallery_service.set_publish_state(map_id, publish=True)


@admin_router.post("/{map_id}/unpublish", response_model=MapRecord)
async def admin_unpublish_map(map_id: str):
    return map_gallery_service.set_publish_state(map_id, publish=False)


@admin_router.post("/{map_id}/layouts", response_model=MapRecord)
async def admin_save_map_layout(map_id: str, payload: MapLayoutConfig):
    return map_gallery_service.save_layout(map_id, payload)
