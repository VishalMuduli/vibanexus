from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import HTTPException, status

from app.models.map_preview import (
    MapPreviewBundle,
    MapPreviewGlobalSettings,
    MapPreviewMetadata,
    MapPreviewStyle,
)
from app.services.catalogue_service import catalogue_service
from app.services.data_gov_in_service import _UPLOADED_BYTES_CACHE as DGI_CACHE
from app.services.firebase_service import firebase_service
from app.services.forest_environment_service import _FOREST_FILE_CACHE as FOREST_CACHE

try:
    from shapely.geometry import shape
except ImportError:  # pragma: no cover
    shape = None

META_COL = "map_preview_metadata"
SETTINGS_COL = "map_preview_settings"
GLOBAL_SETTINGS_DOC = "global"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _extract_geojson_from_bytes(raw: Optional[bytes]) -> Optional[Dict[str, Any]]:
    if not raw:
        return None
    try:
        parsed = json.loads(raw.decode("utf-8"))
        if isinstance(parsed, dict) and parsed.get("type") in ("FeatureCollection", "Feature", "Polygon", "MultiPolygon", "Point", "LineString"):
            return parsed
    except Exception:
        return None
    return None


def _compute_geojson_stats(geojson: Dict[str, Any]) -> Dict[str, Any]:
    features = geojson.get("features") if geojson.get("type") == "FeatureCollection" else [geojson]
    if not isinstance(features, list):
        features = []
    fields: List[str] = []
    sample_attrs: List[Dict[str, Any]] = []
    geom_type: Optional[str] = None
    minx = miny = maxx = maxy = None

    for idx, feat in enumerate(features):
        if not isinstance(feat, dict):
            continue
        props = feat.get("properties")
        if isinstance(props, dict):
            for k in props.keys():
                if k not in fields:
                    fields.append(str(k))
            if idx < 100:
                sample_attrs.append({"__feature_index": idx, **props})
        geom = feat.get("geometry") if "geometry" in feat else feat
        if isinstance(geom, dict) and geom.get("type"):
            if not geom_type:
                geom_type = str(geom["type"])
            if shape is not None:
                try:
                    s = shape(geom)
                    b = s.bounds
                    if len(b) == 4:
                        minx = b[0] if minx is None else min(minx, b[0])
                        miny = b[1] if miny is None else min(miny, b[1])
                        maxx = b[2] if maxx is None else max(maxx, b[2])
                        maxy = b[3] if maxy is None else max(maxy, b[3])
                except Exception:
                    pass

    extent = [round(minx, 6), round(miny, 6), round(maxx, 6), round(maxy, 6)] if minx is not None else None
    return {
        "feature_count": len(features),
        "geometry_type": geom_type,
        "extent": extent,
        "fields": fields,
        "sample_attrs": sample_attrs,
    }


class MapPreviewService:
    def get_global_settings(self) -> MapPreviewGlobalSettings:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_SETTINGS_DOC)
        if not doc:
            return MapPreviewGlobalSettings()
        return MapPreviewGlobalSettings(**doc)

    def update_global_settings(self, payload: MapPreviewGlobalSettings) -> MapPreviewGlobalSettings:
        firebase_service.set_document(SETTINGS_COL, GLOBAL_SETTINGS_DOC, payload.model_dump())
        return payload

    def get_preview_bundle(self, resource_id: str, *, public_only: bool = True) -> MapPreviewBundle:
        res = catalogue_service.get_resource(resource_id, public_only=public_only)
        stored_meta = firebase_service.get_document(META_COL, resource_id) or {}
        settings = self.get_global_settings()

        if public_only and not settings.public_preview_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Public map preview is currently disabled by administrator settings.",
            )

        raw_bytes = FOREST_CACHE.get(resource_id) or DGI_CACHE.get(resource_id)
        geojson = _extract_geojson_from_bytes(raw_bytes) or stored_meta.get("cached_geojson")

        default_style = (
            MapPreviewStyle(**stored_meta["default_style"])
            if stored_meta.get("default_style")
            else MapPreviewStyle()
        )

        licence_text = res.licence or "Licence information not verified."
        fmt = str(res.file_format.value if hasattr(res.file_format, "value") else res.file_format).upper()

        if geojson:
            stats = _compute_geojson_stats(geojson)
            # Enforce max_features_per_response for browser safety
            if geojson.get("type") == "FeatureCollection" and isinstance(geojson.get("features"), list):
                if len(geojson["features"]) > settings.max_features_per_response:
                    geojson = {
                        **geojson,
                        "features": geojson["features"][: settings.max_features_per_response],
                    }

            meta = MapPreviewMetadata(
                preview_id=stored_meta.get("preview_id") or f"prv_{uuid4().hex[:10]}",
                resource_id=resource_id,
                title=res.title,
                preview_type="vector",
                file_format=fmt,
                source_crs=res.crs or "EPSG:4326",
                display_crs=settings.default_crs,
                geometry_type=stats["geometry_type"],
                feature_count=stats["feature_count"],
                geographic_extent=stats["extent"],
                layers=[{"name": res.title, "geometry_type": stats["geometry_type"], "feature_count": stats["feature_count"]}],
                default_style=default_style,
                source_name=res.source_agency,
                licence=licence_text,
                attribution=res.source_attribution,
                preview_available=True,
                preview_status="ready",
                message=f"Loaded {stats['feature_count']} verified vector feature(s).",
                generated_at=stored_meta.get("generated_at") or _now_iso(),
                updated_at=_now_iso(),
            )
            return MapPreviewBundle(
                metadata=meta,
                geojson=geojson,
                attributes_sample=stats["sample_attrs"],
                attribute_fields=stats["fields"],
            )

        # Check if resource has spatial_bounds only (metadata extent) or raster/WMS
        extent = None
        if res.spatial_bounds:
            b = res.spatial_bounds
            extent = [b.min_lon, b.min_lat, b.max_lon, b.max_lat]

        meta = MapPreviewMetadata(
            preview_id=stored_meta.get("preview_id") or f"prv_{uuid4().hex[:10]}",
            resource_id=resource_id,
            title=res.title,
            preview_type="raster" if fmt in ("GEOTIFF", "TIFF", "DEM") else ("wms" if fmt in ("WMS", "WMTS") else "unavailable"),
            file_format=fmt,
            source_crs=res.crs,
            display_crs=settings.default_crs,
            geographic_extent=extent,
            raster_metadata=stored_meta.get("raster_metadata"),
            default_style=default_style,
            source_name=res.source_agency,
            licence=licence_text,
            attribution=res.source_attribution,
            preview_available=False,
            preview_status="unavailable",
            message=(
                f"No browser-renderable geometry or raster tiles are currently cached for this {fmt} resource. "
                "Use the official download or source URL to access the original file."
            ),
            updated_at=_now_iso(),
        )
        return MapPreviewBundle(metadata=meta)

    def generate_or_validate_preview(
        self, resource_id: str, geojson_payload: Optional[Dict[str, Any]] = None
    ) -> MapPreviewMetadata:
        res = catalogue_service.get_resource(resource_id, public_only=False)
        existing = firebase_service.get_document(META_COL, resource_id) or {}
        if geojson_payload:
            existing["cached_geojson"] = geojson_payload
        existing["preview_id"] = existing.get("preview_id") or f"prv_{uuid4().hex[:10]}"
        existing["resource_id"] = resource_id
        existing["generated_at"] = _now_iso()
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(META_COL, resource_id, existing)
        return self.get_preview_bundle(resource_id, public_only=False).metadata

    def update_resource_style(self, resource_id: str, style: MapPreviewStyle) -> MapPreviewMetadata:
        catalogue_service.get_resource(resource_id, public_only=False)
        existing = firebase_service.get_document(META_COL, resource_id) or {}
        existing["preview_id"] = existing.get("preview_id") or f"prv_{uuid4().hex[:10]}"
        existing["resource_id"] = resource_id
        existing["default_style"] = style.model_dump()
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(META_COL, resource_id, existing)
        return self.get_preview_bundle(resource_id, public_only=False).metadata

    def clear_cache(self, resource_id: str) -> Dict[str, str]:
        existing = firebase_service.get_document(META_COL, resource_id)
        if existing and "cached_geojson" in existing:
            existing.pop("cached_geojson", None)
            existing["updated_at"] = _now_iso()
            firebase_service.set_document(META_COL, resource_id, existing)
        return {"resource_id": resource_id, "status": "cache_cleared"}


map_preview_service = MapPreviewService()
