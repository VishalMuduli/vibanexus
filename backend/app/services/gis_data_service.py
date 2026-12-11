import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import httpx
from shapely.geometry import Point, box, shape
from app.core.exceptions import AppException, ForbiddenError, NotFoundError
from app.models.gis_data import (
    GISDataAccessType,
    GISDatasetCreate,
    GISDatasetRecord,
    GISDatasetUpdate,
    GISImportResult,
    GISImportRowError,
    GISValidationReport,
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
GIS_CATEGORIES = {
    ResourceCategory.GIS_DATA.value,
    ResourceCategory.ADMINISTRATIVE_BOUNDARIES.value,
    ResourceCategory.ENVIRONMENTAL_DATA.value,
    ResourceCategory.INFRASTRUCTURE_DATA.value,
    ResourceCategory.WATER_RESOURCES.value,
    ResourceCategory.FOREST_LAND_USE.value,
    ResourceCategory.DEM.value,
}


def _to_gis_record(doc: Dict[str, Any]) -> Optional[GISDatasetRecord]:
    if doc.get("category") not in GIS_CATEGORIES:
        return None
    meta = doc.get("gis_metadata") or {}
    bounds = None
    if doc.get("spatial_bounds"):
        sb = doc["spatial_bounds"]
        bounds = [sb["min_lon"], sb["min_lat"], sb["max_lon"], sb["max_lat"]]

    return GISDatasetRecord(
        resource_id=doc["id"],
        title=doc["title"],
        description=doc["description"],
        subcategory=doc.get("subcategory"),
        dataset_type=meta.get("dataset_type", "vector"),
        file_format=doc.get("file_format", "GEOJSON"),
        available_formats=doc.get("available_formats") or [doc.get("file_format", "GEOJSON")],
        keywords=doc.get("tags") or [],
        country=doc.get("country", "India"),
        state=doc.get("state"),
        district=doc.get("district"),
        sub_district=doc.get("sub_district"),
        geographic_coverage=doc.get("geographic_coverage"),
        bounding_box=meta.get("bounding_box") or bounds,
        crs=doc.get("crs"),
        epsg_code=doc.get("epsg_code"),
        coordinate_units=meta.get("coordinate_units"),
        vector_metadata=meta.get("vector_metadata"),
        raster_metadata=meta.get("raster_metadata"),
        shapefile_components=doc.get("shapefile_components") or [],
        source_id=doc["source_id"],
        source_agency=doc["source_agency"],
        department=doc.get("department"),
        official_website=doc.get("official_website"),
        original_url=doc["original_url"],
        authorized_download_url=doc.get("download_url"),
        storage_path=doc.get("storage_path"),
        file_name=doc.get("file_name"),
        file_size=doc.get("file_size"),
        checksum_sha256=doc.get("checksum"),
        publication_date=doc.get("publication_date"),
        licence=doc.get("licence", "Licence information not verified."),
        attribution=doc.get("source_attribution"),
        redistribution_allowed=doc.get("redistribution_allowed"),
        access_restrictions=doc.get("access_restrictions"),
        access_type=GISDataAccessType(meta.get("access_type", GISDataAccessType.OFFICIAL_EXTERNAL.value)),
        preview_available=bool(doc.get("preview_available", False)),
        download_available=bool(doc.get("download_available", False)),
        preview_geojson=meta.get("preview_geojson"),
        verification_status=doc.get("verification_status", "pending"),
        resource_status=doc.get("resource_status", "draft"),
        availability_status=meta.get("availability_status", "unavailable"),
        file_validation_status=meta.get("file_validation_status", "unvalidated"),
        last_verified_at=doc.get("last_verified_at"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class GISDataService:
    def list_datasets(
        self,
        q: Optional[str] = None,
        subcategory: Optional[str] = None,
        file_format: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        source_id: Optional[str] = None,
        epsg_code: Optional[str] = None,
        lat: Optional[float] = None,
        lon: Optional[float] = None,
        bbox: Optional[str] = None,
        sort_by: str = "updated_at",
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[GISDatasetRecord], int]:
        if (lat is not None and lon is None) or (lon is not None and lat is None):
            raise AppException("INVALID_COORDINATES", "Both lat and lon are required.", 422)
        if lat is not None and lon is not None:
            if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
                raise AppException("INVALID_COORDINATES", "Coordinates out of WGS84 range.", 422)

        bbox_vals: Optional[List[float]] = None
        if bbox:
            parts = [p.strip() for p in bbox.split(",")]
            if len(parts) != 4:
                raise AppException("INVALID_BBOX", "bbox must have 4 values: minLon,minLat,maxLon,maxLat.", 422)
            bbox_vals = [float(p) for p in parts]

        docs = firebase_service.list_documents(COLLECTION)
        items: List[GISDatasetRecord] = []
        for d in docs:
            rec = _to_gis_record(d)
            if not rec:
                continue
            if public_only and (
                rec.resource_status != ResourceStatus.PUBLISHED.value
                or rec.verification_status != VerificationStatus.VERIFIED.value
            ):
                continue
            items.append(rec)

        if q:
            needle = q.strip().lower()
            items = [
                r
                for r in items
                if needle in r.title.lower()
                or needle in r.description.lower()
                or any(needle in k.lower() for k in r.keywords)
                or (r.state and needle in r.state.lower())
                or (r.district and needle in r.district.lower())
            ]
        if subcategory:
            sub = subcategory.strip().lower()
            items = [r for r in items if r.subcategory and sub in r.subcategory.lower()]
        if file_format:
            fmt = file_format.strip().upper()
            items = [r for r in items if r.file_format.upper() == fmt or fmt in [f.upper() for f in r.available_formats]]
        if state:
            st = state.strip().lower()
            items = [r for r in items if r.state and st in r.state.lower()]
        if district:
            dist = district.strip().lower()
            items = [r for r in items if r.district and dist in r.district.lower()]
        if source_id:
            items = [r for r in items if r.source_id == source_id]
        if epsg_code:
            ep = epsg_code.strip().lower()
            items = [
                r
                for r in items
                if (r.epsg_code and ep in r.epsg_code.lower()) or (r.crs and ep in r.crs.lower())
            ]
        if lat is not None and lon is not None:
            pt = Point(lon, lat)
            items = [
                r
                for r in items
                if r.bounding_box and len(r.bounding_box) == 4 and box(*r.bounding_box).intersects(pt)
            ]
        if bbox_vals is not None:
            qb = box(*bbox_vals)
            items = [
                r
                for r in items
                if r.bounding_box and len(r.bounding_box) == 4 and box(*r.bounding_box).intersects(qb)
            ]

        if sort_by == "title":
            items.sort(key=lambda r: r.title.lower())
        elif sort_by == "publication_date":
            items.sort(key=lambda r: r.publication_date or "", reverse=True)
        else:
            items.sort(key=lambda r: r.updated_at, reverse=True)

        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_dataset(self, resource_id: str, public_only: bool = True) -> GISDatasetRecord:
        doc = firebase_service.get_document(COLLECTION, resource_id)
        if not doc:
            raise NotFoundError("GISDataset", resource_id)
        rec = _to_gis_record(doc)
        if not rec:
            raise NotFoundError("GISDataset", resource_id)
        if public_only and (
            rec.resource_status != ResourceStatus.PUBLISHED.value
            or rec.verification_status != VerificationStatus.VERIFIED.value
        ):
            raise NotFoundError("GISDataset", resource_id)
        return rec

    def create_dataset(self, payload: GISDatasetCreate, actor_uid: str = "admin") -> GISDatasetRecord:
        now = datetime.now(timezone.utc).isoformat()
        resource_id = f"res-{uuid4().hex[:12]}"

        bounds = None
        if payload.bounding_box and len(payload.bounding_box) == 4:
            bounds = SpatialBounds(
                min_lon=payload.bounding_box[0],
                min_lat=payload.bounding_box[1],
                max_lon=payload.bounding_box[2],
                max_lat=payload.bounding_box[3],
            )

        fmt_upper = payload.file_format.upper()
        primary_fmt = ResourceFormat[fmt_upper] if fmt_upper in ResourceFormat.__members__ else ResourceFormat.OTHER

        res_create = CatalogueResourceCreate(
            title=payload.title,
            description=payload.description,
            category=ResourceCategory.GIS_DATA,
            subcategory=payload.subcategory,
            tags=payload.keywords,
            state=payload.state,
            district=payload.district,
            geographic_coverage=payload.geographic_coverage,
            spatial_bounds=bounds,
            source_id=payload.source_id,
            source_agency=payload.source_agency,
            department=payload.department,
            official_website=payload.official_website,
            original_url=payload.original_url,
            download_url=payload.authorized_download_url,
            download_origin=(
                DownloadOrigin.OFFICIAL_HOSTED
                if payload.access_type == GISDataAccessType.AUTHORIZED_HOSTED
                else DownloadOrigin.EXTERNAL_OFFICIAL
            ),
            download_available=payload.download_available and payload.access_type != GISDataAccessType.RESTRICTED,
            preview_available=payload.preview_available and payload.access_type != GISDataAccessType.RESTRICTED,
            file_format=primary_fmt,
            file_name=payload.file_name,
            file_size=payload.file_size,
            storage_path=payload.storage_path,
            checksum=payload.checksum_sha256,
            crs=payload.crs,
            epsg_code=payload.epsg_code,
            publication_date=payload.publication_date,
            licence=payload.licence,
            source_attribution=payload.attribution,
            redistribution_allowed=payload.redistribution_allowed,
            access_restrictions=payload.access_restrictions,
            resource_status=ResourceStatus.DRAFT,
        )

        gis_meta = {
            "dataset_type": payload.dataset_type,
            "bounding_box": payload.bounding_box,
            "coordinate_units": payload.coordinate_units,
            "vector_metadata": payload.vector_metadata.model_dump(mode="json") if payload.vector_metadata else None,
            "raster_metadata": payload.raster_metadata.model_dump(mode="json") if payload.raster_metadata else None,
            "access_type": payload.access_type.value,
            "preview_geojson": payload.preview_geojson,
            "availability_status": "unavailable",
            "file_validation_status": "unvalidated",
        }

        record = {
            "id": resource_id,
            **res_create.model_dump(mode="json"),
            "available_formats": payload.available_formats or [payload.file_format],
            "verification_status": VerificationStatus.PENDING.value,
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
            "gis_metadata": gis_meta,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return _to_gis_record(record)  # type: ignore[return-value]

    def update_dataset(self, resource_id: str, payload: GISDatasetUpdate) -> GISDatasetRecord:
        self.get_dataset(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        updates = payload.model_dump(mode="json", exclude_unset=True)
        gis_meta = dict(doc.get("gis_metadata") or {})

        for k in ("bounding_box", "access_type"):
            if k in updates:
                gis_meta[k] = updates.pop(k)
        if "authorized_download_url" in updates:
            doc["download_url"] = updates.pop("authorized_download_url")
        doc.update(updates)
        doc["gis_metadata"] = gis_meta
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_gis_record(doc)  # type: ignore[return-value]

    def validate_dataset(self, resource_id: str, actor_uid: str) -> GISValidationReport:
        rec = self.get_dataset(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        warnings: List[str] = []
        valid = True

        if rec.preview_geojson:
            try:
                geom = shape(rec.preview_geojson)
                if not geom.is_valid:
                    valid = False
                    warnings.append("Preview GeoJSON geometry is invalid.")
            except Exception as exc:
                valid = False
                warnings.append(f"Invalid GeoJSON: {exc}")

        if not rec.crs and not rec.epsg_code:
            warnings.append("CRS / EPSG code is not specified.")

        now = datetime.now(timezone.utc).isoformat()
        gis_meta = dict(doc.get("gis_metadata") or {})
        gis_meta["file_validation_status"] = "valid" if valid else "invalid"
        doc["gis_metadata"] = gis_meta
        if valid:
            doc["verification_status"] = VerificationStatus.VERIFIED.value
            doc["verified_by"] = actor_uid
            doc["last_verified_at"] = now
            if doc.get("resource_status") == ResourceStatus.DRAFT.value:
                doc["resource_status"] = ResourceStatus.VERIFIED.value
        doc["updated_at"] = now
        firebase_service.set_document(COLLECTION, resource_id, doc)

        return GISValidationReport(
            resource_id=resource_id,
            valid=valid,
            detected_format=rec.file_format,
            crs=rec.epsg_code or rec.crs,
            warnings=warnings,
            checked_at=now,
        )

    def set_publish_state(self, resource_id: str, publish: bool) -> GISDatasetRecord:
        rec = self.get_dataset(resource_id, public_only=False)
        if publish and rec.verification_status != VerificationStatus.VERIFIED.value:
            raise ForbiddenError("GIS dataset must be validated/verified before publishing.")
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        doc["resource_status"] = ResourceStatus.PUBLISHED.value if publish else ResourceStatus.DRAFT.value
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_gis_record(doc)  # type: ignore[return-value]

    async def check_availability(self, resource_id: str) -> GISDatasetRecord:
        rec = self.get_dataset(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        target = str(rec.authorized_download_url or rec.original_url)
        reachable = False
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=10.0) as client:
                resp = await client.head(target)
                reachable = 200 <= resp.status_code < 400
        except Exception:
            reachable = False

        gis_meta = dict(doc.get("gis_metadata") or {})
        gis_meta["availability_status"] = "available" if reachable else "unavailable"
        doc["gis_metadata"] = gis_meta
        doc["last_verified_at"] = datetime.now(timezone.utc).isoformat()
        doc["updated_at"] = doc["last_verified_at"]
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_gis_record(doc)  # type: ignore[return-value]

    def import_metadata(
        self, filename: str, raw_bytes: bytes, dry_run: bool = True, actor_uid: str = "admin"
    ) -> GISImportResult:
        lower = filename.lower()
        rows: List[Dict[str, Any]] = []
        if lower.endswith(".csv"):
            reader = csv.DictReader(io.StringIO(raw_bytes.decode("utf-8", errors="replace")))
            rows = [dict(r) for r in reader]
        elif lower.endswith((".geojson", ".json")):
            parsed = json.loads(raw_bytes.decode("utf-8"))
            for feat in parsed.get("features", []):
                props = dict(feat.get("properties") or {})
                props["preview_geojson"] = feat.get("geometry")
                rows.append(props)
        else:
            raise AppException("UNSUPPORTED_IMPORT_FORMAT", "Import supports CSV or GeoJSON metadata files.", 422)

        errors: List[GISImportRowError] = []
        valid_payloads: List[GISDatasetCreate] = []
        seen_titles = set()

        for idx, row in enumerate(rows, start=1):
            title = (row.get("title") or "").strip()
            orig_url = (row.get("original_url") or "").strip()
            if not title:
                errors.append(GISImportRowError(row_number=idx, reason="Missing required 'title'."))
                continue
            if title.lower() in seen_titles:
                errors.append(GISImportRowError(row_number=idx, title=title, reason="Duplicate title in import file."))
                continue
            if not orig_url:
                errors.append(GISImportRowError(row_number=idx, title=title, reason="Missing required 'original_url'."))
                continue

            try:
                payload = GISDatasetCreate(
                    title=title,
                    description=(row.get("description") or title).strip(),
                    subcategory=row.get("subcategory") or None,
                    dataset_type=row.get("dataset_type") or "vector",
                    file_format=(row.get("file_format") or "GEOJSON").upper(),
                    state=row.get("state") or None,
                    district=row.get("district") or None,
                    crs=row.get("crs") or None,
                    epsg_code=row.get("epsg_code") or None,
                    original_url=orig_url,
                    source_agency=row.get("source_agency") or "Government of India",
                    licence=row.get("licence") or "Licence information not verified.",
                    preview_geojson=row.get("preview_geojson"),
                )
                seen_titles.add(title.lower())
                valid_payloads.append(payload)
            except Exception as exc:
                errors.append(GISImportRowError(row_number=idx, title=title, reason=str(exc)))

        imported_count = 0
        if not dry_run:
            for item in valid_payloads:
                self.create_dataset(item, actor_uid=actor_uid)
                imported_count += 1

        return GISImportResult(
            dry_run=dry_run,
            total_rows=len(rows),
            valid_count=len(valid_payloads),
            imported_count=imported_count,
            rejected_count=len(errors),
            errors=errors,
            preview_items=[p.model_dump(mode="json") for p in valid_payloads[:20]],
        )


gis_data_service = GISDataService()
