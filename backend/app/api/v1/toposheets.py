from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from app.core.security import require_admin
from app.models.common import PaginatedResponse
from app.models.toposheet import (
    ToposheetCreate,
    ToposheetImportResult,
    ToposheetRecord,
    ToposheetUpdate,
    ToposheetVerifyRequest,
)
from app.services.toposheet_service import toposheet_service

public_router = APIRouter(prefix="/toposheets", tags=["Toposheet Library"])
admin_router = APIRouter(
    prefix="/admin/toposheets",
    tags=["Admin Toposheets"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("", response_model=PaginatedResponse[ToposheetRecord])
async def list_toposheets(
    q: Optional[str] = Query(default=None),
    scale: Optional[str] = Query(default=None),
    map_series: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """List published and verified toposheet records."""
    items, total = toposheet_service.list_toposheets(
        q=q,
        scale=scale,
        map_series=map_series,
        state=state,
        district=district,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/search", response_model=PaginatedResponse[ToposheetRecord])
async def search_toposheets(
    q: Optional[str] = Query(default=None),
    sheet_number: Optional[str] = Query(default=None),
    scale: Optional[str] = Query(default=None),
    map_series: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    lat: Optional[float] = Query(default=None),
    lon: Optional[float] = Query(default=None),
    bbox: Optional[str] = Query(default=None, description="minLon,minLat,maxLon,maxLat"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    """Search published toposheets by sheet number, scale, series, location, or spatial coordinates."""
    items, total = toposheet_service.list_toposheets(
        q=q,
        sheet_number=sheet_number,
        scale=scale,
        map_series=map_series,
        state=state,
        district=district,
        lat=lat,
        lon=lon,
        bbox=bbox,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/coverage")
async def get_toposheet_coverage():
    """Return GeoJSON FeatureCollection of verified published toposheet footprints."""
    items, total = toposheet_service.list_toposheets(public_only=True, page=1, page_size=500)
    features = []
    for rec in items:
        geom = rec.footprint_geojson
        if not geom and rec.bounding_box and len(rec.bounding_box) == 4:
            minx, miny, maxx, maxy = rec.bounding_box
            geom = {
                "type": "Polygon",
                "coordinates": [[[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy], [minx, miny]]],
            }
        if geom:
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "sheet_id": rec.sheet_id,
                        "sheet_number": rec.sheet_number,
                        "sheet_name": rec.sheet_name,
                        "scale": rec.scale,
                        "availability_status": rec.availability_status.value,
                        "verification_status": rec.verification_status,
                    },
                    "geometry": geom,
                }
            )
    return {
        "total_published_sheets": total,
        "sheets_with_footprints": len(features),
        "feature_collection": {"type": "FeatureCollection", "features": features},
    }


@public_router.get("/{sheet_id}", response_model=ToposheetRecord)
async def get_toposheet(sheet_id: str):
    """Retrieve details for a published toposheet."""
    return toposheet_service.get_toposheet(sheet_id, public_only=True)


@public_router.get("/{sheet_id}/footprint")
async def get_toposheet_footprint(sheet_id: str):
    """Retrieve verified footprint geometry for a published toposheet."""
    rec = toposheet_service.get_toposheet(sheet_id, public_only=True)
    return {
        "sheet_id": rec.sheet_id,
        "sheet_number": rec.sheet_number,
        "bounding_box": rec.bounding_box,
        "footprint_geojson": rec.footprint_geojson,
        "crs": rec.crs,
        "epsg_code": rec.epsg_code,
    }


# --- Admin Endpoints ---


@admin_router.get("", response_model=PaginatedResponse[ToposheetRecord])
async def admin_list_toposheets(
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    items, total = toposheet_service.list_toposheets(q=q, public_only=False, page=page, page_size=page_size)
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@admin_router.get("/{sheet_id}", response_model=ToposheetRecord)
async def admin_get_toposheet(sheet_id: str):
    return toposheet_service.get_toposheet(sheet_id, public_only=False)


@admin_router.post("", response_model=ToposheetRecord, status_code=status.HTTP_201_CREATED)
async def admin_create_toposheet(
    payload: ToposheetCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return toposheet_service.create_toposheet(payload, actor_uid=actor["uid"])


@admin_router.put("/{sheet_id}", response_model=ToposheetRecord)
async def admin_update_toposheet(sheet_id: str, payload: ToposheetUpdate):
    return toposheet_service.update_toposheet(sheet_id, payload)


@admin_router.post("/import", response_model=ToposheetImportResult)
async def admin_import_toposheets(
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True),
    actor: Dict[str, Any] = Depends(require_admin),
):
    data = await file.read()
    return toposheet_service.import_index(
        filename=file.filename or "import.csv",
        raw_bytes=data,
        dry_run=dry_run,
        actor_uid=actor["uid"],
    )


@admin_router.post("/{sheet_id}/verify", response_model=ToposheetRecord)
async def admin_verify_toposheet(
    sheet_id: str,
    payload: ToposheetVerifyRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return toposheet_service.verify_toposheet(sheet_id, payload.status, payload.notes, actor["uid"])


@admin_router.post("/{sheet_id}/availability-check", response_model=ToposheetRecord)
async def admin_check_toposheet_availability(sheet_id: str):
    return await toposheet_service.check_availability(sheet_id)


@admin_router.post("/{sheet_id}/publish", response_model=ToposheetRecord)
async def admin_publish_toposheet(sheet_id: str):
    return toposheet_service.set_publish_state(sheet_id, publish=True)


@admin_router.post("/{sheet_id}/unpublish", response_model=ToposheetRecord)
async def admin_unpublish_toposheet(sheet_id: str):
    return toposheet_service.set_publish_state(sheet_id, publish=False)
