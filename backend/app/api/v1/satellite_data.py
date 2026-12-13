from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from pydantic import BaseModel
from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import get_optional_current_user, is_admin_user, require_admin
from app.models.common import PaginatedResponse
from app.models.satellite_data import (
    SATELLITE_CATEGORIES,
    SatelliteAccessType,
    SatelliteImportResult,
    SatelliteProductCreate,
    SatelliteProductRecord,
    SatelliteProductUpdate,
)
from app.services.satellite_data_service import satellite_data_service

public_router = APIRouter(prefix="/satellite-data", tags=["Satellite Data Library"])
admin_router = APIRouter(
    prefix="/admin/satellite-data",
    tags=["Admin Satellite Data"],
    dependencies=[Depends(require_admin)],
)


class SatelliteVerifyRequest(BaseModel):
    status: str = "verified"
    notes: str = "Verified by administrator."


@public_router.get("", response_model=PaginatedResponse[SatelliteProductRecord])
async def list_satellite_products(
    q: Optional[str] = Query(default=None),
    product_category: Optional[str] = Query(default=None),
    mission_name: Optional[str] = Query(default=None),
    sensor_name: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|acquisition_date|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = satellite_data_service.list_products(
        q=q,
        product_category=product_category,
        mission_name=mission_name,
        sensor_name=sensor_name,
        file_format=file_format,
        state=state,
        district=district,
        start_date=start_date,
        end_date=end_date,
        source_id=source_id,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/search", response_model=PaginatedResponse[SatelliteProductRecord])
async def search_satellite_products(
    q: Optional[str] = Query(default=None),
    product_category: Optional[str] = Query(default=None),
    mission_name: Optional[str] = Query(default=None),
    sensor_name: Optional[str] = Query(default=None),
    file_format: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    lat: Optional[float] = Query(default=None),
    lon: Optional[float] = Query(default=None),
    bbox: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|acquisition_date|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = satellite_data_service.list_products(
        q=q,
        product_category=product_category,
        mission_name=mission_name,
        sensor_name=sensor_name,
        file_format=file_format,
        state=state,
        district=district,
        start_date=start_date,
        end_date=end_date,
        lat=lat,
        lon=lon,
        bbox=bbox,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/categories")
async def list_satellite_categories():
    return SATELLITE_CATEGORIES


@public_router.get("/sources")
async def list_satellite_sources():
    return []


@public_router.get("/{resource_id}", response_model=SatelliteProductRecord)
async def get_satellite_product(resource_id: str):
    return satellite_data_service.get_product(resource_id, public_only=True)


@public_router.get("/{resource_id}/metadata")
async def get_satellite_metadata(resource_id: str):
    rec = satellite_data_service.get_product(resource_id, public_only=True)
    return {
        "resource_id": rec.resource_id,
        "mission_name": rec.mission_name,
        "satellite_name": rec.satellite_name,
        "sensor_name": rec.sensor_name,
        "sensor_type": rec.sensor_type,
        "acquisition_date": rec.acquisition_date,
        "spatial_resolution": rec.spatial_resolution,
        "band_count": rec.band_count,
        "band_information": rec.band_information,
        "crs": rec.epsg_code or rec.crs,
    }


@public_router.get("/{resource_id}/footprint")
async def get_satellite_footprint(resource_id: str):
    rec = satellite_data_service.get_product(resource_id, public_only=True)
    return {
        "resource_id": rec.resource_id,
        "bounding_box": rec.bounding_box,
        "footprint_geojson": rec.footprint_geojson,
        "crs": rec.epsg_code or rec.crs,
    }


@public_router.get("/{resource_id}/preview")
async def get_satellite_preview(
    resource_id: str,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    admin_bypass = is_admin_user(user)
    rec = satellite_data_service.get_product(resource_id, public_only=not admin_bypass)
    if not admin_bypass and rec.access_type == SatelliteAccessType.RESTRICTED:
        raise ForbiddenError("Preview is disabled for restricted satellite products.")
    if not rec.preview_available:
        raise NotFoundError("SatellitePreview", resource_id)
    return {
        "resource_id": rec.resource_id,
        "service_endpoint": str(rec.service_endpoint) if rec.service_endpoint else None,
        "footprint_geojson": rec.footprint_geojson,
        "bounding_box": rec.bounding_box,
        "attribution": rec.attribution,
    }


# --- Admin Endpoints ---


@admin_router.get("", response_model=PaginatedResponse[SatelliteProductRecord])
async def admin_list_satellite_products(
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    items, total = satellite_data_service.list_products(q=q, public_only=False, page=page, page_size=page_size)
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@admin_router.get("/{resource_id}", response_model=SatelliteProductRecord)
async def admin_get_satellite_product(resource_id: str):
    return satellite_data_service.get_product(resource_id, public_only=False)


@admin_router.post("", response_model=SatelliteProductRecord, status_code=status.HTTP_201_CREATED)
async def admin_create_satellite_product(
    payload: SatelliteProductCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return satellite_data_service.create_product(payload, actor_uid=actor["uid"])


@admin_router.put("/{resource_id}", response_model=SatelliteProductRecord)
async def admin_update_satellite_product(resource_id: str, payload: SatelliteProductUpdate):
    return satellite_data_service.update_product(resource_id, payload)


@admin_router.post("/import", response_model=SatelliteImportResult)
async def admin_import_satellite_metadata(
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True),
    actor: Dict[str, Any] = Depends(require_admin),
):
    data = await file.read()
    return satellite_data_service.import_metadata(
        filename=file.filename or "import.csv",
        raw_bytes=data,
        dry_run=dry_run,
        actor_uid=actor["uid"],
    )


@admin_router.post("/{resource_id}/verify", response_model=SatelliteProductRecord)
async def admin_verify_satellite_product(
    resource_id: str,
    payload: SatelliteVerifyRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return satellite_data_service.verify_product(resource_id, payload.status, payload.notes, actor["uid"])


@admin_router.post("/{resource_id}/publish", response_model=SatelliteProductRecord)
async def admin_publish_satellite_product(resource_id: str):
    return satellite_data_service.set_publish_state(resource_id, publish=True)


@admin_router.post("/{resource_id}/unpublish", response_model=SatelliteProductRecord)
async def admin_unpublish_satellite_product(resource_id: str):
    return satellite_data_service.set_publish_state(resource_id, publish=False)


@admin_router.post("/{resource_id}/availability-check", response_model=SatelliteProductRecord)
async def admin_check_satellite_availability(resource_id: str):
    return await satellite_data_service.check_availability(resource_id)
