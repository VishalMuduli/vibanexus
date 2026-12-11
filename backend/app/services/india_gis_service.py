from datetime import datetime, timezone
import math
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from fastapi import HTTPException, status

from app.models.administrative_boundary import (
    AdministrativeLevel,
    BoundaryCreate,
    BoundaryHierarchyResponse,
    BoundaryImportRequest,
    BoundaryImportResult,
    BoundaryRecord,
    BoundaryStatus,
    BoundarySummary,
    BoundaryUpdate,
    BoundaryValidationReport,
    CoordinateLookupResponse,
)
from app.models.common import PaginatedResponse
from app.services.firebase_service import firebase_service
from app.services.search_service import search_service

try:
    from shapely.geometry import Point, shape
except ImportError:  # pragma: no cover
    Point = None
    shape = None

COLLECTION = "administrative_boundaries"

LEVEL_ORDER: Dict[str, int] = {
    AdministrativeLevel.COUNTRY.value: 0,
    AdministrativeLevel.STATE.value: 1,
    AdministrativeLevel.UNION_TERRITORY.value: 1,
    AdministrativeLevel.DISTRICT.value: 2,
    AdministrativeLevel.SUB_DISTRICT.value: 3,
    AdministrativeLevel.TEHSIL.value: 3,
    AdministrativeLevel.TALUK.value: 3,
    AdministrativeLevel.TAHASIL.value: 3,
    AdministrativeLevel.BLOCK.value: 4,
    AdministrativeLevel.MUNICIPAL_CORPORATION.value: 4,
    AdministrativeLevel.MUNICIPALITY.value: 4,
    AdministrativeLevel.NAC.value: 4,
    AdministrativeLevel.CENSUS_TOWN.value: 4,
    AdministrativeLevel.ULB.value: 4,
    AdministrativeLevel.GRAM_PANCHAYAT.value: 5,
    AdministrativeLevel.VILLAGE.value: 6,
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _to_summary(doc: Dict[str, Any]) -> BoundarySummary:
    data = dict(doc)
    geom = data.pop("geometry", None)
    data.pop("validation_report", None)
    data["has_geometry"] = bool(geom or data.get("has_geometry"))
    return BoundarySummary(**data)


def _to_record(doc: Dict[str, Any]) -> BoundaryRecord:
    data = dict(doc)
    data["has_geometry"] = bool(data.get("geometry") or data.get("has_geometry"))
    return BoundaryRecord(**data)


def _is_public(doc: Dict[str, Any]) -> bool:
    return (
        doc.get("status") == BoundaryStatus.PUBLISHED.value
        and bool(doc.get("is_published"))
        and bool(doc.get("is_verified"))
    )


def _estimate_area_sq_km(geom: Any) -> Optional[float]:
    if geom is None or not hasattr(geom, "bounds"):
        return None
    min_x, min_y, max_x, max_y = geom.bounds
    mid_lat = (min_y + max_y) / 2.0
    km_per_deg_lat = 111.32
    km_per_deg_lon = 111.32 * max(0.1, math.cos(math.radians(mid_lat)))
    return round(abs(geom.area) * km_per_deg_lat * km_per_deg_lon, 3)


def _validate_geometry_payload(
    geometry: Optional[Dict[str, Any]], crs: Optional[str]
) -> BoundaryValidationReport:
    errors: List[str] = []
    warnings: List[str] = []
    if not geometry:
        warnings.append("No polygon geometry attached; record is metadata-only until verified geometry is imported.")
        return BoundaryValidationReport(
            is_valid=True,
            geometry_valid=False,
            has_geometry=False,
            crs=crs,
            errors=errors,
            warnings=warnings,
        )

    geom_type = geometry.get("type")
    if geom_type not in ("Polygon", "MultiPolygon"):
        errors.append(f"Unsupported boundary geometry type '{geom_type}'. Expected Polygon or MultiPolygon.")
        return BoundaryValidationReport(
            is_valid=False,
            geometry_valid=False,
            has_geometry=True,
            crs=crs,
            errors=errors,
            warnings=warnings,
        )

    if shape is None:  # pragma: no cover
        warnings.append("Shapely geometry engine unavailable; structural validation only.")
        return BoundaryValidationReport(
            is_valid=True,
            geometry_valid=True,
            has_geometry=True,
            crs=crs,
            errors=errors,
            warnings=warnings,
        )

    try:
        geom = shape(geometry)
    except Exception as exc:
        errors.append(f"Invalid GeoJSON geometry: {exc}")
        return BoundaryValidationReport(
            is_valid=False,
            geometry_valid=False,
            has_geometry=True,
            crs=crs,
            errors=errors,
            warnings=warnings,
        )

    if geom.is_empty:
        errors.append("Geometry is empty.")
        return BoundaryValidationReport(
            is_valid=False,
            geometry_valid=False,
            has_geometry=True,
            crs=crs,
            errors=errors,
            warnings=warnings,
        )

    if not geom.is_valid:
        errors.append("Geometry failed topological validity check (self-intersection or invalid rings).")

    min_x, min_y, max_x, max_y = geom.bounds
    if not (-180.0 <= min_x <= 180.0 and -180.0 <= max_x <= 180.0 and -90.0 <= min_y <= 90.0 and -90.0 <= max_y <= 90.0):
        warnings.append("Coordinates fall outside WGS84 geographic bounds; verify CRS/EPSG projection.")

    centroid_pt = geom.centroid
    return BoundaryValidationReport(
        is_valid=len(errors) == 0,
        geometry_valid=bool(geom.is_valid),
        has_geometry=True,
        crs=crs,
        bbox=[round(min_x, 6), round(min_y, 6), round(max_x, 6), round(max_y, 6)],
        centroid=[round(centroid_pt.x, 6), round(centroid_pt.y, 6)],
        area_sq_km=_estimate_area_sq_km(geom),
        errors=errors,
        warnings=warnings,
    )


class IndiaGisService:
    def _all_docs(self, public_only: bool = True) -> List[Dict[str, Any]]:
        docs = firebase_service.list_documents(COLLECTION)
        if public_only:
            docs = [d for d in docs if _is_public(d)]
        return docs

    def list_boundaries(
        self,
        *,
        levels: Optional[List[str]] = None,
        parent_id: Optional[str] = None,
        state_name: Optional[str] = None,
        district_name: Optional[str] = None,
        status_filter: Optional[str] = None,
        public_only: bool = True,
        page: int = 1,
        page_size: int = 25,
    ) -> PaginatedResponse[BoundarySummary]:
        docs = self._all_docs(public_only=public_only)

        if levels:
            level_set = {lv.lower() for lv in levels}
            docs = [d for d in docs if str(d.get("level", "")).lower() in level_set]
        if parent_id:
            docs = [d for d in docs if d.get("parent_id") == parent_id]
        if state_name:
            target = state_name.strip().lower()
            docs = [
                d
                for d in docs
                if str(d.get("state_name") or "").strip().lower() == target
                or (
                    str(d.get("level", "")).lower() in ("state", "union_territory")
                    and str(d.get("name", "")).strip().lower() == target
                )
            ]
        if district_name:
            target = district_name.strip().lower()
            docs = [
                d
                for d in docs
                if str(d.get("district_name") or "").strip().lower() == target
                or (
                    str(d.get("level", "")).lower() == "district"
                    and str(d.get("name", "")).strip().lower() == target
                )
            ]
        if status_filter and not public_only:
            docs = [d for d in docs if str(d.get("status", "")).lower() == status_filter.strip().lower()]

        docs.sort(key=lambda d: (LEVEL_ORDER.get(str(d.get("level", "")), 99), str(d.get("name", "")).lower()))
        total = len(docs)
        start = (page - 1) * page_size
        sliced = [_to_summary(d) for d in docs[start : start + page_size]]
        return PaginatedResponse.create(items=sliced, page=page, page_size=page_size, total_items=total)

    def search_boundaries(
        self,
        *,
        q: Optional[str] = None,
        level: Optional[str] = None,
        state_name: Optional[str] = None,
        district_name: Optional[str] = None,
        pin_code: Optional[str] = None,
        public_only: bool = True,
        page: int = 1,
        page_size: int = 25,
    ) -> PaginatedResponse[BoundarySummary]:
        docs = self._all_docs(public_only=public_only)

        if level:
            docs = [d for d in docs if str(d.get("level", "")).lower() == level.strip().lower()]
        if state_name:
            target = state_name.strip().lower()
            docs = [
                d
                for d in docs
                if target in str(d.get("state_name") or "").lower()
                or (
                    str(d.get("level", "")).lower() in ("state", "union_territory")
                    and target in str(d.get("name", "")).lower()
                )
            ]
        if district_name:
            target = district_name.strip().lower()
            docs = [
                d
                for d in docs
                if target in str(d.get("district_name") or "").lower()
                or (
                    str(d.get("level", "")).lower() == "district"
                    and target in str(d.get("name", "")).lower()
                )
            ]
        if pin_code:
            pin = pin_code.strip()
            docs = [d for d in docs if pin in [str(p).strip() for p in (d.get("pin_codes") or [])]]

        if q and q.strip():
            term = q.strip().lower()
            matched: List[Tuple[int, Dict[str, Any]]] = []
            for d in docs:
                name = str(d.get("name") or "").lower()
                local_name = str(d.get("local_name") or "").lower()
                alt_names = [str(a).lower() for a in (d.get("alternative_names") or [])]
                code = str(d.get("official_code") or "").lower()
                pins = [str(p).lower() for p in (d.get("pin_codes") or [])]
                haystack = " ".join(
                    [
                        name,
                        local_name,
                        " ".join(alt_names),
                        code,
                        " ".join(pins),
                        str(d.get("state_name") or "").lower(),
                        str(d.get("district_name") or "").lower(),
                        str(d.get("sub_district_name") or "").lower(),
                        str(d.get("block_name") or "").lower(),
                        str(d.get("gram_panchayat_name") or "").lower(),
                    ]
                )
                if term in haystack:
                    score = 0 if name == term else (1 if name.startswith(term) else 2)
                    matched.append((score, d))
            matched.sort(key=lambda item: (item[0], LEVEL_ORDER.get(str(item[1].get("level", "")), 99), str(item[1].get("name", "")).lower()))
            docs = [item[1] for item in matched]
        else:
            docs.sort(key=lambda d: (LEVEL_ORDER.get(str(d.get("level", "")), 99), str(d.get("name", "")).lower()))

        total = len(docs)
        start = (page - 1) * page_size
        sliced = [_to_summary(d) for d in docs[start : start + page_size]]
        return PaginatedResponse.create(items=sliced, page=page, page_size=page_size, total_items=total)

    def get_boundary(self, boundary_id: str, *, public_only: bool = True) -> BoundaryRecord:
        doc = firebase_service.get_document(COLLECTION, boundary_id)
        if not doc or (public_only and not _is_public(doc)):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")
        return _to_record(doc)

    def get_hierarchy(self, boundary_id: str, *, public_only: bool = True) -> BoundaryHierarchyResponse:
        doc = firebase_service.get_document(COLLECTION, boundary_id)
        if not doc or (public_only and not _is_public(doc)):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")

        ancestors: List[BoundarySummary] = []
        visited = {boundary_id}
        curr_parent = doc.get("parent_id")
        while curr_parent and curr_parent not in visited:
            visited.add(curr_parent)
            pdoc = firebase_service.get_document(COLLECTION, curr_parent)
            if not pdoc or (public_only and not _is_public(pdoc)):
                break
            ancestors.append(_to_summary(pdoc))
            curr_parent = pdoc.get("parent_id")
        ancestors.reverse()

        all_docs = self._all_docs(public_only=public_only)
        children = [
            _to_summary(d)
            for d in all_docs
            if d.get("parent_id") == boundary_id
        ]
        children.sort(key=lambda c: (LEVEL_ORDER.get(c.level.value, 99), c.name.lower()))

        return BoundaryHierarchyResponse(
            boundary=_to_summary(doc),
            ancestors=ancestors,
            children=children,
        )

    def lookup_coordinates(self, lat: float, lon: float, *, public_only: bool = True) -> CoordinateLookupResponse:
        if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Coordinates out of range. Latitude must be [-90, 90] and longitude [-180, 180].",
            )

        docs = self._all_docs(public_only=public_only)
        geom_docs = [d for d in docs if d.get("geometry")]
        if not geom_docs:
            return CoordinateLookupResponse(
                latitude=lat,
                longitude=lon,
                matches=[],
                message="No verified administrative boundary geometries are currently published for coordinate lookup.",
            )

        if Point is None or shape is None:  # pragma: no cover
            return CoordinateLookupResponse(
                latitude=lat,
                longitude=lon,
                matches=[],
                message="Spatial geometry engine (Shapely) is unavailable for point-in-polygon lookup.",
            )

        pt = Point(lon, lat)
        matches: List[Dict[str, Any]] = []
        for d in geom_docs:
            bbox = d.get("bbox")
            if bbox and len(bbox) == 4:
                min_x, min_y, max_x, max_y = bbox
                if not (min_x <= lon <= max_x and min_y <= lat <= max_y):
                    continue
            try:
                geom = shape(d["geometry"])
                if geom.covers(pt):
                    matches.append(d)
            except Exception:
                continue

        matches.sort(key=lambda d: (LEVEL_ORDER.get(str(d.get("level", "")), 99), str(d.get("name", "")).lower()))
        summaries = [_to_summary(d) for d in matches]
        msg = (
            f"Found {len(summaries)} verified administrative boundary record(s) covering ({lat:.5f}, {lon:.5f})."
            if summaries
            else f"No published administrative boundary geometry covers ({lat:.5f}, {lon:.5f})."
        )
        return CoordinateLookupResponse(latitude=lat, longitude=lon, matches=summaries, message=msg)

    def get_available_layers(self, *, public_only: bool = True) -> List[Dict[str, Any]]:
        docs = self._all_docs(public_only=public_only)
        counts: Dict[str, Dict[str, int]] = {}
        for d in docs:
            lv = str(d.get("level") or "")
            if not lv:
                continue
            bucket = counts.setdefault(lv, {"total": 0, "with_geometry": 0})
            bucket["total"] += 1
            if d.get("geometry") or d.get("has_geometry"):
                bucket["with_geometry"] += 1

        layers = [
            {
                "level": lv,
                "total_records": info["total"],
                "geometry_records": info["with_geometry"],
            }
            for lv, info in counts.items()
        ]
        layers.sort(key=lambda item: LEVEL_ORDER.get(item["level"], 99))
        return layers

    def get_area_resources(
        self,
        *,
        state: Optional[str] = None,
        district: Optional[str] = None,
        q: Optional[str] = None,
        category: Optional[str] = None,
        page: int = 1,
        page_size: int = 12,
    ) -> Dict[str, Any]:
        return search_service.execute_search(
            q=q,
            category=category,
            state=state,
            district=district,
            page=page,
            page_size=page_size,
        )

    def create_boundary(self, payload: BoundaryCreate, user_id: str) -> BoundaryRecord:
        if payload.parent_id:
            parent = firebase_service.get_document(COLLECTION, payload.parent_id)
            if not parent:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Parent boundary '{payload.parent_id}' does not exist.",
                )

        report = _validate_geometry_payload(payload.geometry, payload.crs)
        now = _now_iso()
        boundary_id = f"bnd_{uuid4().hex[:12]}"
        doc: Dict[str, Any] = payload.model_dump(mode="json")
        doc.update(
            {
                "boundary_id": boundary_id,
                "bbox": payload.bbox or report.bbox,
                "centroid": payload.centroid or report.centroid,
                "area_sq_km": payload.area_sq_km if payload.area_sq_km is not None else report.area_sq_km,
                "has_geometry": bool(payload.geometry),
                "status": BoundaryStatus.DRAFT.value,
                "verification_status": "pending",
                "is_verified": False,
                "is_published": False,
                "validation_report": report.model_dump(),
                "created_at": now,
                "updated_at": now,
                "created_by": user_id,
                "verified_by": None,
                "verified_at": None,
                "published_at": None,
            }
        )
        firebase_service.set_document(COLLECTION, boundary_id, doc)
        return _to_record(doc)

    def update_boundary(self, boundary_id: str, payload: BoundaryUpdate) -> BoundaryRecord:
        existing = firebase_service.get_document(COLLECTION, boundary_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")

        updates = payload.model_dump(exclude_unset=True, mode="json")
        if updates.get("parent_id"):
            if updates["parent_id"] == boundary_id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Boundary cannot be its own parent.")
            if not firebase_service.get_document(COLLECTION, updates["parent_id"]):
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent boundary not found.")

        merged = dict(existing)
        merged.update(updates)
        if "geometry" in updates or "crs" in updates:
            report = _validate_geometry_payload(merged.get("geometry"), merged.get("crs"))
            merged["validation_report"] = report.model_dump()
            merged["has_geometry"] = bool(merged.get("geometry"))
            if "bbox" not in updates:
                merged["bbox"] = report.bbox
            if "centroid" not in updates:
                merged["centroid"] = report.centroid
            if "area_sq_km" not in updates:
                merged["area_sq_km"] = report.area_sq_km
        merged["updated_at"] = _now_iso()
        firebase_service.set_document(COLLECTION, boundary_id, merged)
        return _to_record(merged)

    def validate_boundary(self, boundary_id: str) -> BoundaryRecord:
        existing = firebase_service.get_document(COLLECTION, boundary_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")
        report = _validate_geometry_payload(existing.get("geometry"), existing.get("crs"))
        existing["validation_report"] = report.model_dump()
        existing["bbox"] = existing.get("bbox") or report.bbox
        existing["centroid"] = existing.get("centroid") or report.centroid
        existing["area_sq_km"] = existing.get("area_sq_km") if existing.get("area_sq_km") is not None else report.area_sq_km
        if report.is_valid and existing.get("status") == BoundaryStatus.DRAFT.value:
            existing["status"] = BoundaryStatus.VALIDATED.value
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(COLLECTION, boundary_id, existing)
        return _to_record(existing)

    def verify_boundary(self, boundary_id: str, user_id: str) -> BoundaryRecord:
        existing = firebase_service.get_document(COLLECTION, boundary_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")
        report = _validate_geometry_payload(existing.get("geometry"), existing.get("crs"))
        if not report.is_valid:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot verify boundary with invalid geometry: {'; '.join(report.errors)}",
            )
        if not existing.get("source_name") and not existing.get("source_url"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source attribution (source_name or source_url) is required before verification.",
            )
        now = _now_iso()
        existing["validation_report"] = report.model_dump()
        existing["status"] = BoundaryStatus.VERIFIED.value
        existing["verification_status"] = "verified"
        existing["is_verified"] = True
        existing["verified_by"] = user_id
        existing["verified_at"] = now
        existing["updated_at"] = now
        firebase_service.set_document(COLLECTION, boundary_id, existing)
        return _to_record(existing)

    def publish_boundary(self, boundary_id: str) -> BoundaryRecord:
        existing = firebase_service.get_document(COLLECTION, boundary_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")
        if not existing.get("is_verified"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Boundary must be verified before publishing to public India GIS Explorer.",
            )
        now = _now_iso()
        existing["status"] = BoundaryStatus.PUBLISHED.value
        existing["is_published"] = True
        existing["published_at"] = now
        existing["updated_at"] = now
        firebase_service.set_document(COLLECTION, boundary_id, existing)
        return _to_record(existing)

    def archive_boundary(self, boundary_id: str) -> BoundaryRecord:
        existing = firebase_service.get_document(COLLECTION, boundary_id)
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Administrative boundary not found.")
        existing["status"] = BoundaryStatus.ARCHIVED.value
        existing["is_published"] = False
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(COLLECTION, boundary_id, existing)
        return _to_record(existing)

    def import_boundaries(self, payload: BoundaryImportRequest, user_id: str) -> BoundaryImportResult:
        result = BoundaryImportResult()
        if not payload.geojson and not payload.csv_rows:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide either a GeoJSON FeatureCollection or csv_rows to import.",
            )

        if payload.geojson:
            features = payload.geojson.get("features")
            if payload.geojson.get("type") != "FeatureCollection" or not isinstance(features, list):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="GeoJSON payload must be a FeatureCollection with a features array.",
                )
            for idx, feat in enumerate(features):
                if not isinstance(feat, dict):
                    result.error_count += 1
                    result.errors.append(f"Feature #{idx + 1}: not a JSON object.")
                    continue
                props = feat.get("properties") or {}
                geom = feat.get("geometry")
                name_val = str(props.get(payload.name_field) or props.get("name") or props.get("NAME") or "").strip()
                if not name_val:
                    result.skipped_count += 1
                    result.warnings.append(f"Feature #{idx + 1}: missing '{payload.name_field}' property; skipped.")
                    continue
                official_code = (
                    str(props.get(payload.code_field)).strip()
                    if payload.code_field and props.get(payload.code_field) is not None
                    else None
                )
                report = _validate_geometry_payload(geom, payload.crs)
                if not report.is_valid:
                    result.error_count += 1
                    result.errors.append(f"Feature '{name_val}': {'; '.join(report.errors)}")
                    continue
                create_req = BoundaryCreate(
                    name=name_val,
                    level=payload.level,
                    parent_id=payload.parent_id,
                    state_name=payload.state_name or props.get("state_name") or props.get("STATE"),
                    district_name=payload.district_name or props.get("district_name") or props.get("DISTRICT"),
                    sub_district_name=props.get("sub_district_name") or props.get("TEHSIL") or props.get("TAHASIL"),
                    block_name=props.get("block_name") or props.get("BLOCK"),
                    gram_panchayat_name=props.get("gram_panchayat_name") or props.get("GP"),
                    official_code=official_code,
                    source_id=payload.source_id,
                    source_name=payload.source_name,
                    source_url=payload.source_url,
                    department=payload.department,
                    licence=payload.licence,
                    attribution=payload.attribution,
                    crs=payload.crs,
                    epsg_code=payload.epsg_code,
                    version=payload.version,
                    geometry=geom,
                )
                rec = self.create_boundary(create_req, user_id)
                result.imported_count += 1
                result.boundary_ids.append(rec.boundary_id)

        if payload.csv_rows:
            for idx, row in enumerate(payload.csv_rows):
                name_val = str(row.get(payload.name_field) or row.get("name") or "").strip()
                if not name_val:
                    result.skipped_count += 1
                    result.warnings.append(f"Row #{idx + 1}: missing '{payload.name_field}'; skipped.")
                    continue
                official_code = (
                    str(row.get(payload.code_field)).strip()
                    if payload.code_field and row.get(payload.code_field) is not None
                    else None
                )
                create_req = BoundaryCreate(
                    name=name_val,
                    level=payload.level,
                    parent_id=payload.parent_id,
                    state_name=payload.state_name or row.get("state_name"),
                    district_name=payload.district_name or row.get("district_name"),
                    sub_district_name=row.get("sub_district_name"),
                    block_name=row.get("block_name"),
                    gram_panchayat_name=row.get("gram_panchayat_name"),
                    official_code=official_code,
                    source_id=payload.source_id,
                    source_name=payload.source_name,
                    source_url=payload.source_url,
                    department=payload.department,
                    licence=payload.licence,
                    attribution=payload.attribution,
                    crs=payload.crs,
                    epsg_code=payload.epsg_code,
                    version=payload.version,
                )
                rec = self.create_boundary(create_req, user_id)
                result.imported_count += 1
                result.boundary_ids.append(rec.boundary_id)

        return result


india_gis_service = IndiaGisService()
