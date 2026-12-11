from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
from app.core.exceptions import ForbiddenError, NotFoundError
from app.models.map_gallery import (
    MapAccessType,
    MapCreate,
    MapExportRecord,
    MapExportRequest,
    MapLayoutConfig,
    MapRecord,
    MapUpdate,
)
from app.models.resource import (
    CatalogueResourceCreate,
    DownloadOrigin,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    SpatialBounds,
    VerificationStatus,
)
from app.services.firebase_service import firebase_service

COLLECTION = "resources"
EXPORTS_COLLECTION = "map_exports"


def _to_map_record(doc: Dict[str, Any]) -> Optional[MapRecord]:
    if doc.get("category") != ResourceCategory.MAP_GALLERY.value:
        return None
    meta = doc.get("map_gallery_metadata") or {}
    bounds = None
    if doc.get("spatial_bounds"):
        sb = doc["spatial_bounds"]
        bounds = [sb["min_lon"], sb["min_lat"], sb["max_lon"], sb["max_lat"]]

    return MapRecord(
        map_id=meta.get("map_id", doc["id"]),
        resource_id=doc["id"],
        title=doc["title"],
        description=doc["description"],
        map_category=doc.get("subcategory") or meta.get("map_category", "administrative"),
        map_type=meta.get("map_type", "Thematic Map"),
        keywords=doc.get("tags") or [],
        thumbnail_path=meta.get("thumbnail_path"),
        country=doc.get("country", "India"),
        state=doc.get("state"),
        district=doc.get("district"),
        geographic_coverage=doc.get("geographic_coverage"),
        bounding_box=meta.get("bounding_box") or bounds,
        crs=doc.get("crs"),
        epsg_code=doc.get("epsg_code"),
        map_scale=doc.get("map_scale"),
        source_resource_ids=meta.get("source_resource_ids") or [],
        layers=meta.get("layers") or [],
        layout_configuration=meta.get("layout_configuration"),
        preview_geojson=meta.get("preview_geojson"),
        source_id=doc["source_id"],
        source_agency=doc["source_agency"],
        official_source_url=doc["original_url"],
        authorized_download_url=doc.get("download_url"),
        available_formats=doc.get("available_formats") or [doc.get("file_format", "PDF")],
        file_size=doc.get("file_size"),
        publication_date=doc.get("publication_date"),
        licence=doc.get("licence", "Licence information not verified."),
        attribution=doc.get("source_attribution") or doc["source_agency"],
        access_type=MapAccessType(meta.get("access_type", MapAccessType.OFFICIAL_EXTERNAL.value)),
        access_restrictions=doc.get("access_restrictions"),
        preview_available=bool(doc.get("preview_available", False)),
        download_available=bool(doc.get("download_available", False)),
        featured=bool(doc.get("featured", False)),
        verification_status=doc.get("verification_status", "pending_verification"),
        publication_status=doc.get("resource_status", "draft"),
        availability_status=meta.get("availability_status", "unavailable"),
        created_by=doc.get("created_by"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class MapGalleryService:
    def list_maps(
        self,
        q: Optional[str] = None,
        map_category: Optional[str] = None,
        map_type: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        source_id: Optional[str] = None,
        featured_only: bool = False,
        sort_by: str = "updated_at",
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[MapRecord], int]:
        docs = firebase_service.list_documents(COLLECTION)
        items: List[MapRecord] = []
        for d in docs:
            rec = _to_map_record(d)
            if not rec:
                continue
            if public_only and (
                rec.publication_status != ResourceStatus.PUBLISHED.value
                or rec.verification_status != VerificationStatus.VERIFIED.value
            ):
                continue
            items.append(rec)

        if q:
            needle = q.strip().lower()
            items = [
                m
                for m in items
                if needle in m.title.lower()
                or needle in m.description.lower()
                or any(needle in k.lower() for k in m.keywords)
                or (m.state and needle in m.state.lower())
                or (m.district and needle in m.district.lower())
            ]
        if map_category:
            mc = map_category.strip().lower()
            items = [m for m in items if mc in m.map_category.lower()]
        if map_type:
            mt = map_type.strip().lower()
            items = [m for m in items if mt in m.map_type.lower()]
        if state:
            st = state.strip().lower()
            items = [m for m in items if m.state and st in m.state.lower()]
        if district:
            dist = district.strip().lower()
            items = [m for m in items if m.district and dist in m.district.lower()]
        if source_id:
            items = [m for m in items if m.source_id == source_id]
        if featured_only:
            items = [m for m in items if m.featured]

        if sort_by == "title":
            items.sort(key=lambda m: m.title.lower())
        elif sort_by == "publication_date":
            items.sort(key=lambda m: m.publication_date or "", reverse=True)
        else:
            items.sort(key=lambda m: m.updated_at, reverse=True)

        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_map(self, map_id: str, public_only: bool = True) -> MapRecord:
        docs = firebase_service.list_documents(COLLECTION)
        for d in docs:
            rec = _to_map_record(d)
            if rec and (rec.map_id == map_id or rec.resource_id == map_id):
                if public_only and (
                    rec.publication_status != ResourceStatus.PUBLISHED.value
                    or rec.verification_status != VerificationStatus.VERIFIED.value
                ):
                    raise NotFoundError("MapRecord", map_id)
                return rec
        raise NotFoundError("MapRecord", map_id)

    def create_map(self, payload: MapCreate, actor_uid: str = "admin") -> MapRecord:
        now = datetime.now(timezone.utc).isoformat()
        map_id = f"map-{uuid4().hex[:10]}"
        resource_id = f"res-{uuid4().hex[:12]}"

        bounds = None
        if payload.bounding_box and len(payload.bounding_box) == 4:
            bounds = SpatialBounds(
                min_lon=payload.bounding_box[0],
                min_lat=payload.bounding_box[1],
                max_lon=payload.bounding_box[2],
                max_lat=payload.bounding_box[3],
            )

        res_create = CatalogueResourceCreate(
            title=payload.title,
            description=payload.description,
            category=ResourceCategory.MAP_GALLERY,
            subcategory=payload.map_category,
            tags=payload.keywords,
            state=payload.state,
            district=payload.district,
            geographic_coverage=payload.geographic_coverage,
            spatial_bounds=bounds,
            source_id=payload.source_id,
            source_agency=payload.source_agency,
            original_url=payload.official_source_url,
            download_url=payload.authorized_download_url,
            download_origin=(
                DownloadOrigin.OFFICIAL_HOSTED
                if payload.access_type == MapAccessType.AUTHORIZED_HOSTED
                else DownloadOrigin.EXTERNAL_OFFICIAL
            ),
            download_available=payload.download_available and payload.access_type != MapAccessType.RESTRICTED,
            preview_available=payload.preview_available and payload.access_type != MapAccessType.RESTRICTED,
            file_format=ResourceFormat.PDF,
            file_size=payload.file_size,
            crs=payload.crs,
            epsg_code=payload.epsg_code,
            map_scale=payload.map_scale,
            publication_date=payload.publication_date,
            licence=payload.licence,
            source_attribution=payload.attribution,
            access_restrictions=payload.access_restrictions,
            featured=payload.featured,
            resource_status=ResourceStatus.DRAFT,
        )

        map_meta = {
            "map_id": map_id,
            "map_category": payload.map_category,
            "map_type": payload.map_type,
            "thumbnail_path": payload.thumbnail_path,
            "bounding_box": payload.bounding_box,
            "source_resource_ids": payload.source_resource_ids,
            "layers": [l.model_dump(mode="json") for l in payload.layers],
            "layout_configuration": payload.layout_configuration.model_dump(mode="json")
            if payload.layout_configuration
            else None,
            "preview_geojson": payload.preview_geojson,
            "access_type": payload.access_type.value,
            "availability_status": "unavailable",
        }

        record = {
            "id": resource_id,
            **res_create.model_dump(mode="json"),
            "available_formats": payload.available_formats or ["PDF"],
            "verification_status": "pending_verification",
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
            "map_gallery_metadata": map_meta,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return _to_map_record(record)  # type: ignore[return-value]

    def update_map(self, map_id: str, payload: MapUpdate) -> MapRecord:
        rec = self.get_map(map_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        updates = payload.model_dump(mode="json", exclude_unset=True)
        meta = dict(doc.get("map_gallery_metadata") or {})

        for k in ("map_category", "map_type", "layers", "layout_configuration", "access_type"):
            if k in updates:
                meta[k] = updates.pop(k)
        if "authorized_download_url" in updates:
            doc["download_url"] = updates.pop("authorized_download_url")
        doc.update(updates)
        doc["map_gallery_metadata"] = meta
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_map_record(doc)  # type: ignore[return-value]

    def save_layout(self, map_id: str, layout: MapLayoutConfig) -> MapRecord:
        return self.update_map(map_id, MapUpdate(layout_configuration=layout))

    def verify_map(self, map_id: str, status: str, notes: str, actor_uid: str) -> MapRecord:
        rec = self.get_map(map_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        now = datetime.now(timezone.utc).isoformat()
        doc["verification_status"] = status
        doc["verification_notes"] = notes
        doc["verified_by"] = actor_uid
        doc["last_verified_at"] = now
        doc["updated_at"] = now
        if status == VerificationStatus.VERIFIED.value and doc.get("resource_status") == ResourceStatus.DRAFT.value:
            doc["resource_status"] = ResourceStatus.VERIFIED.value
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_map_record(doc)  # type: ignore[return-value]

    def set_publish_state(self, map_id: str, publish: bool) -> MapRecord:
        rec = self.get_map(map_id, public_only=False)
        if publish and rec.verification_status != VerificationStatus.VERIFIED.value:
            raise ForbiddenError("Map must be verified before publishing.")
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        doc["resource_status"] = ResourceStatus.PUBLISHED.value if publish else ResourceStatus.DRAFT.value
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_map_record(doc)  # type: ignore[return-value]

    def request_export(
        self, map_id: str, payload: MapExportRequest, uid: str
    ) -> MapExportRecord:
        rec = self.get_map(map_id, public_only=True)
        if rec.access_type == MapAccessType.RESTRICTED:
            raise ForbiddenError("Export is not permitted for restricted maps.")

        now = datetime.now(timezone.utc).isoformat()
        export_id = f"exp-{uuid4().hex[:12]}"

        # Honest check for backend PDF/raster rendering dependencies
        has_renderer = False
        try:
            import reportlab  # type: ignore[import-not-found] # noqa: F401
            has_renderer = True
        except ImportError:
            has_renderer = False

        status = "failed" if not has_renderer else "pending"
        message = (
            "Map export renderer (ReportLab/Matplotlib/GDAL) is not installed in this runtime."
            if not has_renderer
            else "Export queued for rendering."
        )

        export_rec = MapExportRecord(
            export_id=export_id,
            map_id=rec.map_id,
            user_id=uid,
            export_format=payload.export_format,
            page_size=payload.page_size,
            orientation=payload.orientation,
            dpi=payload.dpi,
            crs=payload.crs,
            status=status,
            message=message,
            created_at=now,
        )
        firebase_service.set_document(EXPORTS_COLLECTION, export_id, export_rec.model_dump(mode="json"))
        return export_rec

    def get_export(self, export_id: str, uid: str, is_admin: bool = False) -> MapExportRecord:
        doc = firebase_service.get_document(EXPORTS_COLLECTION, export_id)
        if not doc:
            raise NotFoundError("MapExport", export_id)
        rec = MapExportRecord(**doc)
        if not is_admin and rec.user_id != uid:
            raise ForbiddenError("You do not have permission to access this export.")
        return rec

    def list_all_exports(self) -> List[MapExportRecord]:
        docs = firebase_service.list_documents(EXPORTS_COLLECTION)
        items = [MapExportRecord(**d) for d in docs]
        return sorted(items, key=lambda e: e.created_at, reverse=True)


map_gallery_service = MapGalleryService()
