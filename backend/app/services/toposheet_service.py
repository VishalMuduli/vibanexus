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
from app.models.toposheet import (
    ToposheetAccessType,
    ToposheetAvailabilityStatus,
    ToposheetCreate,
    ToposheetImportResult,
    ToposheetImportRowError,
    ToposheetRecord,
    ToposheetUpdate,
)
from app.services.firebase_service import firebase_service

COLLECTION = "resources"


def _to_toposheet_record(doc: Dict[str, Any]) -> Optional[ToposheetRecord]:
    meta = doc.get("toposheet_metadata")
    if doc.get("category") != ResourceCategory.TOPOSHEET.value or not isinstance(meta, dict):
        return None
    merged = {
        **meta,
        "resource_id": doc["id"],
        "verification_status": doc.get("verification_status", "pending_verification"),
        "resource_status": doc.get("resource_status", "draft"),
        "last_checked": doc.get("last_verified_at"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }
    return ToposheetRecord(**merged)


def _validate_coordinates(lon: float, lat: float) -> None:
    if not (-180.0 <= lon <= 180.0 and -90.0 <= lat <= 90.0):
        raise AppException(
            code="INVALID_COORDINATES",
            message="Coordinates must be valid WGS84 decimal degrees (lon: -180..180, lat: -90..90).",
            status_code=422,
        )


def _intersects_point(rec: ToposheetRecord, lon: float, lat: float) -> bool:
    pt = Point(lon, lat)
    if rec.footprint_geojson:
        try:
            geom = shape(rec.footprint_geojson)
            return geom.is_valid and geom.intersects(pt)
        except Exception:
            return False
    if rec.bounding_box and len(rec.bounding_box) == 4:
        minx, miny, maxx, maxy = rec.bounding_box
        return minx <= lon <= maxx and miny <= lat <= maxy
    return False


def _intersects_bbox(rec: ToposheetRecord, bbox_vals: List[float]) -> bool:
    query_box = box(*bbox_vals)
    if rec.footprint_geojson:
        try:
            geom = shape(rec.footprint_geojson)
            return geom.is_valid and geom.intersects(query_box)
        except Exception:
            return False
    if rec.bounding_box and len(rec.bounding_box) == 4:
        return box(*rec.bounding_box).intersects(query_box)
    return False


class ToposheetService:
    def list_toposheets(
        self,
        q: Optional[str] = None,
        sheet_number: Optional[str] = None,
        scale: Optional[str] = None,
        map_series: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        lat: Optional[float] = None,
        lon: Optional[float] = None,
        bbox: Optional[str] = None,
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[ToposheetRecord], int]:
        if (lat is not None and lon is None) or (lon is not None and lat is None):
            raise AppException("INVALID_COORDINATES", "Both lat and lon are required.", 422)
        if lat is not None and lon is not None:
            _validate_coordinates(lon, lat)

        bbox_vals: Optional[List[float]] = None
        if bbox:
            parts = [p.strip() for p in bbox.split(",")]
            if len(parts) != 4:
                raise AppException("INVALID_BBOX", "bbox must have 4 comma-separated values: minLon,minLat,maxLon,maxLat.", 422)
            try:
                bbox_vals = [float(p) for p in parts]
                _validate_coordinates(bbox_vals[0], bbox_vals[1])
                _validate_coordinates(bbox_vals[2], bbox_vals[3])
            except ValueError:
                raise AppException("INVALID_BBOX", "bbox values must be numeric.", 422)

        docs = firebase_service.list_documents(COLLECTION)
        items: List[ToposheetRecord] = []
        for d in docs:
            rec = _to_toposheet_record(d)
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
                if needle in r.sheet_number.lower()
                or (r.sheet_name and needle in r.sheet_name.lower())
                or (r.state and needle in r.state.lower())
                or (r.district and needle in r.district.lower())
                or (r.geographic_coverage and needle in r.geographic_coverage.lower())
            ]
        if sheet_number:
            sn = sheet_number.strip().lower()
            items = [r for r in items if sn in r.sheet_number.lower()]
        if scale:
            sc = scale.strip().lower()
            items = [r for r in items if r.scale and sc in r.scale.lower()]
        if map_series:
            ms = map_series.strip().lower()
            items = [r for r in items if r.map_series and ms in r.map_series.lower()]
        if state:
            st = state.strip().lower()
            items = [r for r in items if r.state and st in r.state.lower()]
        if district:
            dist = district.strip().lower()
            items = [r for r in items if r.district and dist in r.district.lower()]
        if lat is not None and lon is not None:
            items = [r for r in items if _intersects_point(r, lon, lat)]
        if bbox_vals is not None:
            items = [r for r in items if _intersects_bbox(r, bbox_vals)]

        items.sort(key=lambda r: r.sheet_number)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_toposheet(self, sheet_id: str, public_only: bool = True) -> ToposheetRecord:
        docs = firebase_service.list_documents(COLLECTION)
        for d in docs:
            rec = _to_toposheet_record(d)
            if rec and (rec.sheet_id == sheet_id or rec.resource_id == sheet_id):
                if public_only and (
                    rec.resource_status != ResourceStatus.PUBLISHED.value
                    or rec.verification_status != VerificationStatus.VERIFIED.value
                ):
                    raise NotFoundError("Toposheet", sheet_id)
                return rec
        raise NotFoundError("Toposheet", sheet_id)

    def create_toposheet(self, payload: ToposheetCreate, actor_uid: str = "admin") -> ToposheetRecord:
        existing_sheets, _ = self.list_toposheets(sheet_number=payload.sheet_number, public_only=False, page_size=50)
        if any(s.sheet_number.lower() == payload.sheet_number.lower() for s in existing_sheets):
            raise AppException(
                code="DUPLICATE_SHEET_NUMBER",
                message=f"Toposheet '{payload.sheet_number}' already exists in the index.",
                status_code=409,
            )

        if payload.footprint_geojson:
            try:
                geom = shape(payload.footprint_geojson)
                if not geom.is_valid:
                    raise AppException("INVALID_GEOMETRY", "Footprint GeoJSON geometry is invalid.", 422)
            except AppException:
                raise
            except Exception as exc:
                raise AppException("INVALID_GEOMETRY", f"Unable to parse footprint geometry: {exc}", 422)

        now = datetime.now(timezone.utc).isoformat()
        sheet_id = f"topo-{uuid4().hex[:10]}"
        resource_id = f"res-{uuid4().hex[:12]}"

        bounds = None
        if payload.bounding_box and len(payload.bounding_box) == 4:
            bounds = SpatialBounds(
                min_lon=payload.bounding_box[0],
                min_lat=payload.bounding_box[1],
                max_lon=payload.bounding_box[2],
                max_lat=payload.bounding_box[3],
            )

        primary_fmt = ResourceFormat.PDF
        if payload.available_formats:
            first = payload.available_formats[0].upper()
            if first in ResourceFormat.__members__:
                primary_fmt = ResourceFormat[first]

        title = (
            f"Toposheet {payload.sheet_number} — {payload.sheet_name}"
            if payload.sheet_name
            else f"Toposheet {payload.sheet_number}"
        )
        desc = (
            f"Survey sheet {payload.sheet_number}"
            + (f" ({payload.scale})" if payload.scale else "")
            + (f" covering {payload.geographic_coverage}" if payload.geographic_coverage else "")
            + f" from {payload.organization}."
        )

        meta_dict = {
            "sheet_id": sheet_id,
            **payload.model_dump(mode="json"),
            "availability_status": ToposheetAvailabilityStatus.UNAVAILABLE.value,
        }

        res_create = CatalogueResourceCreate(
            title=title,
            description=desc,
            category=ResourceCategory.TOPOSHEET,
            source_id=payload.source_id,
            source_agency=payload.organization,
            original_url=payload.official_source_url,
            download_url=payload.authorized_download_url,
            download_origin=(
                DownloadOrigin.OFFICIAL_HOSTED
                if payload.access_type == ToposheetAccessType.AUTHORIZED_HOSTED
                else DownloadOrigin.EXTERNAL_OFFICIAL
            ),
            download_available=payload.access_type
            in (ToposheetAccessType.OFFICIAL_DOWNLOAD, ToposheetAccessType.AUTHORIZED_HOSTED)
            and bool(payload.authorized_download_url),
            preview_available=bool(payload.footprint_geojson or payload.bounding_box),
            file_format=primary_fmt,
            licence=payload.licence,
            tags=[t for t in [payload.sheet_number, payload.scale, payload.map_series, payload.state, payload.district] if t],
            state=payload.state,
            district=payload.district,
            geographic_coverage=payload.geographic_coverage,
            spatial_bounds=bounds,
            crs=payload.crs,
            epsg_code=payload.epsg_code,
            map_sheet_number=payload.sheet_number,
            map_scale=payload.scale,
            map_series=payload.map_series,
            publication_date=payload.publication_year,
            resource_status=ResourceStatus.DRAFT,
        )

        record = {
            "id": resource_id,
            **res_create.model_dump(mode="json"),
            "verification_status": "pending_verification",
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
            "toposheet_metadata": meta_dict,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return _to_toposheet_record(record)  # type: ignore[return-value]

    def update_toposheet(self, sheet_id: str, payload: ToposheetUpdate) -> ToposheetRecord:
        rec = self.get_toposheet(sheet_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        meta = dict(doc.get("toposheet_metadata", {}))
        updates = payload.model_dump(mode="json", exclude_unset=True)
        meta.update(updates)
        doc["toposheet_metadata"] = meta
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_toposheet_record(doc)  # type: ignore[return-value]

    def verify_toposheet(self, sheet_id: str, status: str, notes: str, actor_uid: str) -> ToposheetRecord:
        rec = self.get_toposheet(sheet_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        now = datetime.now(timezone.utc).isoformat()
        doc["verification_status"] = status
        doc["verification_notes"] = notes
        doc["verified_by"] = actor_uid
        doc["last_verified_at"] = now
        doc["updated_at"] = now
        if status == "verified" and doc.get("resource_status") in ("draft", "pending_verification"):
            doc["resource_status"] = ResourceStatus.VERIFIED.value
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_toposheet_record(doc)  # type: ignore[return-value]

    def set_publish_state(self, sheet_id: str, publish: bool) -> ToposheetRecord:
        rec = self.get_toposheet(sheet_id, public_only=False)
        if publish and rec.verification_status != "verified":
            raise ForbiddenError("Toposheet must be verified before publishing.")
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        doc["resource_status"] = ResourceStatus.PUBLISHED.value if publish else ResourceStatus.DRAFT.value
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_toposheet_record(doc)  # type: ignore[return-value]

    async def check_availability(self, sheet_id: str) -> ToposheetRecord:
        rec = self.get_toposheet(sheet_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, rec.resource_id)
        assert doc is not None
        target = str(rec.authorized_download_url or rec.official_source_url)
        reachable = False
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=10.0) as client:
                resp = await client.head(target)
                reachable = 200 <= resp.status_code < 400
        except Exception:
            reachable = False

        meta = dict(doc.get("toposheet_metadata", {}))
        meta["availability_status"] = (
            ToposheetAvailabilityStatus.AVAILABLE.value
            if reachable
            else ToposheetAvailabilityStatus.UNAVAILABLE.value
        )
        doc["toposheet_metadata"] = meta
        doc["last_verified_at"] = datetime.now(timezone.utc).isoformat()
        doc["updated_at"] = doc["last_verified_at"]
        firebase_service.set_document(COLLECTION, rec.resource_id, doc)
        return _to_toposheet_record(doc)  # type: ignore[return-value]

    def import_index(
        self, filename: str, raw_bytes: bytes, dry_run: bool = True, actor_uid: str = "admin"
    ) -> ToposheetImportResult:
        lower = filename.lower()
        rows: List[Dict[str, Any]] = []

        if lower.endswith(".csv"):
            reader = csv.DictReader(io.StringIO(raw_bytes.decode("utf-8", errors="replace")))
            rows = [dict(r) for r in reader]
        elif lower.endswith((".geojson", ".json")):
            parsed = json.loads(raw_bytes.decode("utf-8"))
            for feat in parsed.get("features", []):
                props = dict(feat.get("properties") or {})
                props["footprint_geojson"] = feat.get("geometry")
                rows.append(props)
        elif lower.endswith((".kml", ".kmz")):
            import xml.etree.ElementTree as ET
            import zipfile

            kml_bytes = raw_bytes
            if lower.endswith(".kmz"):
                with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                    kml_name = next((n for n in zf.namelist() if n.lower().endswith(".kml")), None)
                    if not kml_name:
                        raise AppException("INVALID_KMZ", "KMZ archive does not contain a .kml file.", 422)
                    kml_bytes = zf.read(kml_name)
            root = ET.fromstring(kml_bytes.decode("utf-8", errors="replace"))
            for pm in root.iter():
                if pm.tag.endswith("Placemark"):
                    row_data: Dict[str, Any] = {}
                    for child in pm.iter():
                        if child.tag.endswith("SimpleData") and child.attrib.get("name"):
                            row_data[child.attrib["name"]] = (child.text or "").strip()
                        elif child.tag.endswith("Data") and child.attrib.get("name"):
                            val_el = next((c for c in child if c.tag.endswith("value")), None)
                            if val_el is not None:
                                row_data[child.attrib["name"]] = (val_el.text or "").strip()
                        elif child.tag.endswith("name") and child.text and "sheet_number" not in row_data:
                            row_data["sheet_number"] = child.text.strip()
                    if row_data:
                        rows.append(row_data)
        elif lower.endswith(".zip"):
            import zipfile

            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = zf.namelist()
                csv_name = next((n for n in names if n.lower().endswith(".csv")), None)
                geo_name = next((n for n in names if n.lower().endswith((".geojson", ".json"))), None)
                if geo_name:
                    parsed = json.loads(zf.read(geo_name).decode("utf-8"))
                    for feat in parsed.get("features", []):
                        props = dict(feat.get("properties") or {})
                        props["footprint_geojson"] = feat.get("geometry")
                        rows.append(props)
                elif csv_name:
                    reader = csv.DictReader(io.StringIO(zf.read(csv_name).decode("utf-8", errors="replace")))
                    rows = [dict(r) for r in reader]
                else:
                    try:
                        import tempfile
                        import geopandas as gpd  # type: ignore

                        with tempfile.TemporaryDirectory() as tmpd:
                            zf.extractall(tmpd)
                            shp = next((f"{tmpd}/{n}" for n in names if n.lower().endswith(".shp")), None)
                            if not shp:
                                raise AppException("UNSUPPORTED_ZIP", "ZIP must contain a .shp, .geojson, or .csv index.", 422)
                            gdf = gpd.read_file(shp)
                            for _, rec in gdf.iterrows():
                                props = {k: ("" if v is None else str(v)) for k, v in rec.items() if k != "geometry"}
                                if rec.geometry is not None:
                                    props["footprint_geojson"] = rec.geometry.__geo_interface__
                                rows.append(props)
                    except AppException:
                        raise
                    except Exception as exc:
                        raise AppException("UNSUPPORTED_IMPORT_FORMAT", f"Unable to parse ZIP index: {exc}", 422)
        else:
            raise AppException(
                "UNSUPPORTED_IMPORT_FORMAT",
                "Index import supports CSV, GeoJSON/JSON, KML/KMZ, or ZIP (containing CSV, GeoJSON, or Shapefile). For individual Toposheet PDFs, GeoTIFFs, images, or raw files, use the Universal File Upload section.",
                422,
            )

        errors: List[ToposheetImportRowError] = []
        valid_payloads: List[ToposheetCreate] = []
        seen_numbers = set()

        for idx, row in enumerate(rows, start=1):
            sn = (row.get("sheet_number") or "").strip()
            src_url = (row.get("official_source_url") or "").strip()
            if not sn:
                errors.append(ToposheetImportRowError(row_number=idx, reason="Missing required 'sheet_number'."))
                continue
            if sn.lower() in seen_numbers:
                errors.append(ToposheetImportRowError(row_number=idx, sheet_number=sn, reason="Duplicate sheet_number in import file."))
                continue
            if not src_url:
                errors.append(ToposheetImportRowError(row_number=idx, sheet_number=sn, reason="Missing required 'official_source_url'."))
                continue

            try:
                payload = ToposheetCreate(
                    sheet_number=sn,
                    sheet_name=row.get("sheet_name") or None,
                    map_series=row.get("map_series") or None,
                    scale=row.get("scale") or None,
                    edition=row.get("edition") or None,
                    publication_year=row.get("publication_year") or None,
                    state=row.get("state") or None,
                    district=row.get("district") or None,
                    geographic_coverage=row.get("geographic_coverage") or None,
                    footprint_geojson=row.get("footprint_geojson"),
                    crs=row.get("crs") or None,
                    epsg_code=row.get("epsg_code") or None,
                    official_source_url=src_url,
                    licence=row.get("licence") or "Licence information not verified.",
                )
                seen_numbers.add(sn.lower())
                valid_payloads.append(payload)
            except Exception as exc:
                errors.append(ToposheetImportRowError(row_number=idx, sheet_number=sn, reason=str(exc)))

        imported_count = 0
        if not dry_run:
            for item in valid_payloads:
                try:
                    self.create_toposheet(item, actor_uid=actor_uid)
                    imported_count += 1
                except Exception as exc:
                    errors.append(
                        ToposheetImportRowError(row_number=0, sheet_number=item.sheet_number, reason=str(exc))
                    )

        return ToposheetImportResult(
            dry_run=dry_run,
            total_rows=len(rows),
            valid_count=len(valid_payloads),
            imported_count=imported_count,
            rejected_count=len(errors),
            errors=errors,
            preview_sheets=[p.model_dump(mode="json") for p in valid_payloads[:20]],
        )


toposheet_service = ToposheetService()
