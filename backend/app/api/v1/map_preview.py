from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query

from app.core.security import require_admin
from app.models.map_preview import (
    MapPreviewBundle,
    MapPreviewGlobalSettings,
    MapPreviewMetadata,
    MapPreviewStyle,
)
from app.services.map_preview_service import map_preview_service

public_router = APIRouter(prefix="/map-preview", tags=["Interactive Map Preview"])
admin_router = APIRouter(
    prefix="/admin/map-preview",
    tags=["Admin Map Preview"],
    dependencies=[Depends(require_admin)],
)


@public_router.get("/settings", response_model=MapPreviewGlobalSettings)
def public_get_preview_settings() -> MapPreviewGlobalSettings:
    return map_preview_service.get_global_settings()


@public_router.get("/{resource_id}", response_model=MapPreviewBundle)
def public_get_preview(resource_id: str) -> MapPreviewBundle:
    return map_preview_service.get_preview_bundle(resource_id, public_only=True)


@public_router.get("/{resource_id}/metadata", response_model=MapPreviewMetadata)
def public_get_preview_metadata(resource_id: str) -> MapPreviewMetadata:
    return map_preview_service.get_preview_bundle(resource_id, public_only=True).metadata


@public_router.get("/{resource_id}/layers")
def public_get_preview_layers(resource_id: str) -> List[Dict[str, Any]]:
    return map_preview_service.get_preview_bundle(resource_id, public_only=True).metadata.layers


@public_router.get("/{resource_id}/features")
def public_get_preview_features(resource_id: str) -> Optional[Dict[str, Any]]:
    return map_preview_service.get_preview_bundle(resource_id, public_only=True).geojson


@public_router.get("/{resource_id}/attributes")
def public_get_preview_attributes(
    resource_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> Dict[str, Any]:
    bundle = map_preview_service.get_preview_bundle(resource_id, public_only=True)
    start = (page - 1) * page_size
    return {
        "fields": bundle.attribute_fields,
        "rows": bundle.attributes_sample[start : start + page_size],
        "total": len(bundle.attributes_sample),
    }


@public_router.get("/{resource_id}/extent")
def public_get_preview_extent(resource_id: str) -> Dict[str, Any]:
    meta = map_preview_service.get_preview_bundle(resource_id, public_only=True).metadata
    return {"resource_id": resource_id, "extent": meta.geographic_extent, "crs": meta.display_crs}


@public_router.get("/{resource_id}/legend")
def public_get_preview_legend(resource_id: str) -> Dict[str, Any]:
    meta = map_preview_service.get_preview_bundle(resource_id, public_only=True).metadata
    return {
        "title": meta.title,
        "source_name": meta.source_name,
        "licence": meta.licence,
        "attribution": meta.attribution,
        "crs": meta.source_crs,
        "style": meta.default_style.model_dump(),
    }


@public_router.get("/{resource_id}/raster-info")
def public_get_raster_info(resource_id: str) -> Dict[str, Any]:
    meta = map_preview_service.get_preview_bundle(resource_id, public_only=True).metadata
    return {
        "resource_id": resource_id,
        "preview_type": meta.preview_type,
        "raster_metadata": meta.raster_metadata,
        "crs": meta.source_crs,
    }


# ------------------------------------------------------------------
# Admin Endpoints
# ------------------------------------------------------------------
@admin_router.get("/settings", response_model=MapPreviewGlobalSettings)
def admin_get_global_settings() -> MapPreviewGlobalSettings:
    return map_preview_service.get_global_settings()


@admin_router.put("/settings", response_model=MapPreviewGlobalSettings)
def admin_update_global_settings(payload: MapPreviewGlobalSettings) -> MapPreviewGlobalSettings:
    return map_preview_service.update_global_settings(payload)


@admin_router.post("/{resource_id}/generate", response_model=MapPreviewMetadata)
def admin_generate_preview(
    resource_id: str,
    geojson: Optional[Dict[str, Any]] = None,
) -> MapPreviewMetadata:
    return map_preview_service.generate_or_validate_preview(resource_id, geojson_payload=geojson)


@admin_router.post("/{resource_id}/validate", response_model=MapPreviewMetadata)
def admin_validate_preview(resource_id: str) -> MapPreviewMetadata:
    return map_preview_service.generate_or_validate_preview(resource_id)


@admin_router.put("/{resource_id}/settings", response_model=MapPreviewMetadata)
def admin_update_resource_style(resource_id: str, style: MapPreviewStyle) -> MapPreviewMetadata:
    return map_preview_service.update_resource_style(resource_id, style)


@admin_router.delete("/{resource_id}/cache")
def admin_clear_cache(resource_id: str) -> Dict[str, str]:
    return map_preview_service.clear_cache(resource_id)
