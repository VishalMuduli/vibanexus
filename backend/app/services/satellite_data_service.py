import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import httpx
from shapely.geometry import Point, box, shape
from app.core.exceptions import AppException, ForbiddenError, NotFoundError
from app.models.resource import (
    CatalogueResourceCreate,
    DownloadOrigin,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    SpatialBounds,
    VerificationStatus,
)
from app.models.satellite_data import (
    SatelliteAccessType,
    SatelliteImportResult,
    SatelliteImportRowError,
    SatelliteProductCreate,
    SatelliteProductRecord,
    SatelliteProductUpdate,
)
from app.services.firebase_service import firebase_service

COLLECTION = "resources"


def _to_sat_record(doc: Dict[str, Any]) -> Optional[SatelliteProductRecord]:
    if doc.get("category") != ResourceCategory.SATELLITE_DATA.value:
        return None
    meta = doc.get("satellite_metadata") or {}
    bounds = None
    if doc.get("spatial_bounds"):
        sb = doc["spatial_bounds"]
        bounds = [sb["min_lon"], sb["min_lat"], sb["max_lon"], sb["max_lat"]]

    return SatelliteProductRecord(
        resource_id=doc["id"],
        title=doc["title"],
        description=doc["description"],
        product_category=doc.get("subcategory") or meta.get("product_category", "optical"),
        product_type=meta.get("product_type", "Multispectral"),
        keywords=doc.get("tags") or [],
        mission_name=meta.get("mission_name"),
        satellite_name=meta.get("satellite_name"),
        sensor_name=meta.get("sensor_name"),
        sensor_type=meta.get("sensor_type"),
        product_level=meta.get("product_level"),
        processing_level=meta.get("processing_level"),
        scene_id=meta.get("scene_id"),
        acquisition_date=meta.get("acquisition_date"),
        processing_date=meta.get("processing_date"),
        publication_date=doc.get("publication_date"),
        country=doc.get("country", "India"),
        state=doc.get("state"),
        district=doc.get("district"),
        geographic_coverage=doc.get("geographic_coverage"),
        bounding_box=meta.get("bounding_box") or bounds,
        footprint_geojson=meta.get("footprint_geojson"),
        crs=doc.get("crs"),
        epsg_code=doc.get("epsg_code"),
        spatial_resolution=meta.get("spatial_resolution"),
        raster_dimensions=meta.get("raster_dimensions"),
        band_count=meta.get("band_count"),
        band_information=meta.get("band_information") or [],
        file_format=doc.get("file_format", "GEOTIFF"),
        available_formats=doc.get("available_formats") or [doc.get("file_format", "GEOTIFF")],
        file_size=doc.get("file_size"),
        processing_method=meta.get("processing_method"),
        source_id=doc["source_id"],
        source_agency=doc["source_agency"],
        official_source_url=doc["original_url"],
        authorized_download_url=doc.get("download_url"),
        service_endpoint=meta.get("service_endpoint"),
        licence=doc.get("licence", "Licence information not verified."),
        attribution=doc.get("source_attribution") or doc["source_agency"],
        access_type=SatelliteAccessType(meta.get("access_type", SatelliteAccessType.OFFICIAL_EXTERNAL.value)),
        access_restrictions=doc.get("access_restrictions"),
        preview_available=bool(doc.get("preview_available", False)),
        download_available=bool(doc.get("download_available", False)),
        verification_status=doc.get("verification_status", "pending_verification"),
        resource_status=doc.get("resource_status", "draft"),
        availability_status=meta.get("availability_status", "unavailable"),
        last_verified_at=doc.get("last_verified_at"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class SatelliteDataService:
    def list_products(
        self,
        q: Optional[str] = None,
        product_category: Optional[str] = None,
        mission_name: Optional[str] = None,
        sensor_name: Optional[str] = None,
        file_format: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        source_id: Optional[str] = None,
        lat: Optional[float] = None,
        lon: Optional[float] = None,
        bbox: Optional[str] = None,
        sort_by: str = "updated_at",
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[SatelliteProductRecord], int]:
        if (lat is not None and lon is None) or (lon is not None and lat is None):
            raise AppException("INVALID_COORDINATES", "Both lat and lon are required.", 422)
        if lat is not None and lon is not None:
            if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
                raise AppException("INVALID_COORDINATES", "Coordinates out of WGS84 range.", 422)

        bbox_vals: Optional[List[float]] = None
        if bbox:
            parts = [p.strip() for p in bbox.split(",")]
            if len(parts) != 4:
                raise AppException("INVALID_BBOX", "bbox must have 4 comma-separated values.", 422)
            bbox_vals = [float(p) for p in parts]

        docs = firebase_service.list_documents(COLLECTION)
        items: List[SatelliteProductRecord] = []
        for d in docs:
            rec = _to_sat_record(d)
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
                or (r.mission_name and needle in r.mission_name.lower())
                or (r.sensor_name and needle in r.sensor_name.lower())
                or (r.scene_id and needle in r.scene_id.lower())
                or any(needle in k.lower() for k in r.keywords)
            ]
        if product_category:
            pc = product_category.strip().lower()
            items = [r for r in items if pc in r.product_category.lower()]
        if mission_name:
            mn = mission_name.strip().lower()
            items = [r for r in items if r.mission_name and mn in r.mission_name.lower()]
        if sensor_name:
            sn = sensor_name.strip().lower()
            items = [r for r in items if r.sensor_name and sn in r.sensor_name.lower()]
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
        if start_date:
            items = [r for r in items if r.acquisition_date and r.acquisition_date >= start_date]
        if end_date:
            items = [r for r in items if r.acquisition_date and r.acquisition_date <= end_date]
        if lat is not None and lon is not None:
            pt = Point(lon, lat)
            items = [
                r
                for r in items
                if (r.footprint_geojson and shape(r.footprint_geojson).intersects(pt))
                or (r.bounding_box and len(r.bounding_box) == 4 and box(*r.bounding_box).intersects(pt))
            ]
        if bbox_vals is not None:
            qb = box(*bbox_vals)
            items = [
                r
                for r in items
                if r.bounding_box and len(r.bounding_box) == 4 and box(*r.bounding_box).intersects(qb)
            ]

        if sort_by == "acquisition_date":
            items.sort(key=lambda r: r.acquisition_date or "", reverse=True)
        elif sort_by == "publication_date":
            items.sort(key=lambda r: r.publication_date or "", reverse=True)
        elif sort_by == "title":
            items.sort(key=lambda r: r.title.lower())
        else:
            items.sort(key=lambda r: r.updated_at, reverse=True)

        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_product(self, resource_id: str, public_only: bool = True) -> SatelliteProductRecord:
        doc = firebase_service.get_document(COLLECTION, resource_id)
        if not doc:
            raise NotFoundError("SatelliteProduct", resource_id)
        rec = _to_sat_record(doc)
        if not rec:
            raise NotFoundError("SatelliteProduct", resource_id)
        if public_only and (
            rec.resource_status != ResourceStatus.PUBLISHED.value
            or rec.verification_status != VerificationStatus.VERIFIED.value
        ):
            raise NotFoundError("SatelliteProduct", resource_id)
        return rec

    def create_product(self, payload: SatelliteProductCreate, actor_uid: str = "admin") -> SatelliteProductRecord:
        now = datetime.now(timezone.utc).isoformat()
        resource_id = f"sat-{uuid4().hex[:12]}"

        bounds = None
        if payload.bounding_box and len(payload.bounding_box) == 4:
            bounds = SpatialBounds(
                min_lon=payload.bounding_box[0],
                min_lat=payload.bounding_box[1],
                max_lon=payload.bounding_box[2],
                max_lat=payload.bounding_box[3],
            )

        fmt_upper = payload.file_format.upper()
        primary_fmt = ResourceFormat[fmt_upper] if fmt_upper in ResourceFormat.__members__ else ResourceFormat.GEOTIFF

        res_create = CatalogueResourceCreate(
            title=payload.title,
            description=payload.description,
            category=ResourceCategory.SATELLITE_DATA,
            subcategory=payload.product_category,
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
                if payload.access_type == SatelliteAccessType.AUTHORIZED_HOSTED
                else DownloadOrigin.EXTERNAL_OFFICIAL
            ),
            download_available=payload.download_available and payload.access_type != SatelliteAccessType.RESTRICTED,
            preview_available=payload.preview_available and payload.access_type != SatelliteAccessType.RESTRICTED,
            file_format=primary_fmt,
            file_size=payload.file_size,
            crs=payload.crs,
            epsg_code=payload.epsg_code,
            publication_date=payload.publication_date,
            licence=payload.licence,
            source_attribution=payload.attribution,
            access_restrictions=payload.access_restrictions,
            resource_status=ResourceStatus.DRAFT,
        )

        sat_meta = {
            "product_category": payload.product_category,
            "product_type": payload.product_type,
            "mission_name": payload.mission_name,
            "satellite_name": payload.satellite_name,
            "sensor_name": payload.sensor_name,
            "sensor_type": payload.sensor_type,
            "product_level": payload.product_level,
            "processing_level": payload.processing_level,
            "scene_id": payload.scene_id,
            "acquisition_date": payload.acquisition_date,
            "processing_date": payload.processing_date,
            "bounding_box": payload.bounding_box,
            "footprint_geojson": payload.footprint_geojson,
            "spatial_resolution": payload.spatial_resolution,
            "raster_dimensions": payload.raster_dimensions,
            "band_count": payload.band_count,
            "band_information": payload.band_information,
            "processing_method": payload.processing_method,
            "service_endpoint": str(payload.service_endpoint) if payload.service_endpoint else None,
            "access_type": payload.access_type.value,
            "availability_status": "unavailable",
        }

        record = {
            "id": resource_id,
            **res_create.model_dump(mode="json"),
            "available_formats": payload.available_formats or [payload.file_format],
            "verification_status": "pending_verification",
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
            "satellite_metadata": sat_meta,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return _to_sat_record(record)  # type: ignore[return-value]

    def update_product(self, resource_id: str, payload: SatelliteProductUpdate) -> SatelliteProductRecord:
        self.get_product(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        updates = payload.model_dump(mode="json", exclude_unset=True)
        sat_meta = dict(doc.get("satellite_metadata") or {})

        meta_keys = {
            "product_category",
            "product_type",
            "mission_name",
            "satellite_name",
            "sensor_name",
            "acquisition_date",
            "spatial_resolution",
            "access_type",
        }
        for k in list(updates.keys()):
            if k in meta_keys:
                sat_meta[k] = updates.pop(k)
        if "authorized_download_url" in updates:
            doc["download_url"] = updates.pop("authorized_download_url")
        doc.update(updates)
        doc["satellite_metadata"] = sat_meta
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_sat_record(doc)  # type: ignore[return-value]

    def verify_product(self, resource_id: str, status: str, notes: str, actor_uid: str) -> SatelliteProductRecord:
        self.get_product(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        now = datetime.now(timezone.utc).isoformat()
        doc["verification_status"] = status
        doc["verification_notes"] = notes
        doc["verified_by"] = actor_uid
        doc["last_verified_at"] = now
        doc["updated_at"] = now
        if status == VerificationStatus.VERIFIED.value and doc.get("resource_status") == ResourceStatus.DRAFT.value:
            doc["resource_status"] = ResourceStatus.VERIFIED.value
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_sat_record(doc)  # type: ignore[return-value]

    def set_publish_state(self, resource_id: str, publish: bool) -> SatelliteProductRecord:
        rec = self.get_product(resource_id, public_only=False)
        if publish and rec.verification_status != VerificationStatus.VERIFIED.value:
            raise ForbiddenError("Satellite product must be verified before publishing.")
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        doc["resource_status"] = ResourceStatus.PUBLISHED.value if publish else ResourceStatus.DRAFT.value
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_sat_record(doc)  # type: ignore[return-value]

    async def check_availability(self, resource_id: str) -> SatelliteProductRecord:
        rec = self.get_product(resource_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, resource_id)
        assert doc is not None
        target = str(rec.authorized_download_url or rec.official_source_url)
        reachable = False
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=10.0) as client:
                resp = await client.head(target)
                reachable = 200 <= resp.status_code < 400
        except Exception:
            reachable = False

        sat_meta = dict(doc.get("satellite_metadata") or {})
        sat_meta["availability_status"] = "available" if reachable else "unavailable"
        doc["satellite_metadata"] = sat_meta
        doc["last_verified_at"] = datetime.now(timezone.utc).isoformat()
        doc["updated_at"] = doc["last_verified_at"]
        firebase_service.set_document(COLLECTION, resource_id, doc)
        return _to_sat_record(doc)  # type: ignore[return-value]

    def import_metadata(
        self, filename: str, raw_bytes: bytes, dry_run: bool = True, actor_uid: str = "admin"
    ) -> SatelliteImportResult:
        lower = filename.lower()
        rows: List[Dict[str, Any]] = []
        if lower.endswith(".csv"):
            reader = csv.DictReader(io.StringIO(raw_bytes.decode("utf-8", errors="replace")))
            rows = [dict(r) for r in reader]
        elif lower.endswith((".geojson", ".json")):
            parsed = json.loads(raw_bytes.decode("utf-8"))
            if isinstance(parsed, dict) and "features" in parsed:
                for feat in parsed.get("features", []):
                    props = dict(feat.get("properties") or {})
                    props["footprint_geojson"] = feat.get("geometry")
                    rows.append(props)
            else:
                rows = parsed if isinstance(parsed, list) else parsed.get("products", [])
        else:
            raise AppException("UNSUPPORTED_IMPORT_FORMAT", "Import supports CSV, JSON, or GeoJSON.", 422)

        errors: List[SatelliteImportRowError] = []
        valid_payloads: List[SatelliteProductCreate] = []
        seen_titles = set()

        for idx, row in enumerate(rows, start=1):
            title = (row.get("title") or "").strip()
            orig_url = (row.get("official_source_url") or "").strip()
            if not title:
                errors.append(SatelliteImportRowError(row_number=idx, reason="Missing required 'title'."))
                continue
            if not orig_url:
                errors.append(SatelliteImportRowError(row_number=idx, title=title, reason="Missing required 'official_source_url'."))
                continue
            if title.lower() in seen_titles:
                errors.append(SatelliteImportRowError(row_number=idx, title=title, reason="Duplicate title in import file."))
                continue

            try:
                payload = SatelliteProductCreate(
                    title=title,
                    description=(row.get("description") or title).strip(),
                    product_category=row.get("product_category") or "optical",
                    mission_name=row.get("mission_name") or None,
                    satellite_name=row.get("satellite_name") or None,
                    sensor_name=row.get("sensor_name") or None,
                    acquisition_date=row.get("acquisition_date") or None,
                    spatial_resolution=row.get("spatial_resolution") or None,
                    state=row.get("state") or None,
                    district=row.get("district") or None,
                    footprint_geojson=row.get("footprint_geojson"),
                    official_source_url=orig_url,
                    source_agency=row.get("source_agency") or "ISRO Bhuvan",
                    licence=row.get("licence") or "Licence information not verified.",
                )
                seen_titles.add(title.lower())
                valid_payloads.append(payload)
            except Exception as exc:
                errors.append(SatelliteImportRowError(row_number=idx, title=title, reason=str(exc)))

        imported_count = 0
        if not dry_run:
            for item in valid_payloads:
                self.create_product(item, actor_uid=actor_uid)
                imported_count += 1

        return SatelliteImportResult(
            dry_run=dry_run,
            total_rows=len(rows),
            valid_count=len(valid_payloads),
            imported_count=imported_count,
            rejected_count=len(errors),
            errors=errors,
            preview_items=[p.model_dump(mode="json") for p in valid_payloads[:20]],
        )


satellite_data_service = SatelliteDataService()
