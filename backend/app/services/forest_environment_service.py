from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from app.models.common import PaginatedResponse
from app.models.forest_environment import (
    FOREST_ENV_CATEGORY_LABELS,
    EnvironmentCategory,
    ForestEnvDashboardStats,
    ForestEnvDatasetCreate,
    ForestEnvDatasetRecord,
    ForestEnvDatasetUpdate,
    ForestEnvVersionRecord,
)
from app.models.resource import (
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
    DownloadOrigin,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    VerificationStatus,
)
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service
from app.services.download_verification_service import _is_safe_external_url as _validate_safe_external_url

try:
    from shapely.geometry import shape
except ImportError:  # pragma: no cover
    shape = None

META_COL = "forest_environment_metadata"
VERSIONS_COL = "forest_environment_versions"
BLOCKED_EXTENSIONS = {".exe", ".bat", ".cmd", ".sh", ".ps1", ".msi", ".dll", ".vbs", ".js"}

_FOREST_FILE_CACHE: Dict[str, bytes] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _map_format(fmt: str) -> ResourceFormat:
    normalized = fmt.strip().upper().replace(".", "")
    if normalized in ResourceFormat.__members__:
        return ResourceFormat[normalized]
    mapping = {
        "XLS": ResourceFormat.XLSX,
        "DOC": ResourceFormat.DOCX,
        "TIF": ResourceFormat.GEOTIFF,
        "JPG": ResourceFormat.JPEG,
        "GML": ResourceFormat.OTHER,
        "COG": ResourceFormat.GEOTIFF,
    }
    return mapping.get(normalized, ResourceFormat.OTHER)


def _merge_record(res_doc: Dict[str, Any], meta_doc: Dict[str, Any], public_only: bool) -> ForestEnvDatasetRecord:
    env_cat = str(meta_doc.get("environment_category", EnvironmentCategory.OTHER_ENVIRONMENTAL.value))
    return ForestEnvDatasetRecord(
        resource_id=res_doc["id"],
        title=res_doc["title"],
        slug=res_doc.get("slug"),
        description=res_doc["description"],
        environment_category=EnvironmentCategory(env_cat),
        environment_category_label=FOREST_ENV_CATEGORY_LABELS.get(env_cat, env_cat),
        subcategory=res_doc.get("subcategory"),
        forest_type=meta_doc.get("forest_type"),
        protected_area_category=meta_doc.get("protected_area_category"),
        boundary_legal_status=meta_doc.get("boundary_legal_status"),
        department=res_doc.get("department") or res_doc.get("source_agency", ""),
        organization=meta_doc.get("organization"),
        source_name=meta_doc.get("source_name") or res_doc.get("source_agency", ""),
        official_source_website=meta_doc.get("official_source_website") or res_doc.get("original_url", ""),
        source_url=res_doc.get("original_url", ""),
        original_download_url=res_doc.get("download_url")
        if res_doc.get("download_origin") != DownloadOrigin.OFFICIAL_HOSTED.value
        else None,
        hosted_download_url=res_doc.get("download_url")
        if res_doc.get("download_origin") == DownloadOrigin.OFFICIAL_HOSTED.value
        else None,
        storage_path=meta_doc.get("storage_path"),
        original_filename=meta_doc.get("original_filename"),
        file_format=str(res_doc.get("file_format", "GEOJSON")),
        file_size=res_doc.get("file_size"),
        raster_or_vector=meta_doc.get("raster_or_vector", "vector"),
        geometry_type=meta_doc.get("geometry_type"),
        spatial_resolution=meta_doc.get("spatial_resolution"),
        crs=meta_doc.get("crs") or res_doc.get("crs"),
        bounding_box=meta_doc.get("bounding_box"),
        state=res_doc.get("state"),
        district=res_doc.get("district"),
        forest_division=meta_doc.get("forest_division"),
        forest_range=meta_doc.get("forest_range"),
        forest_beat=meta_doc.get("forest_beat"),
        geographic_coverage=res_doc.get("geographic_coverage"),
        reference_year=meta_doc.get("reference_year"),
        classification_system=meta_doc.get("classification_system"),
        official_identifier=meta_doc.get("official_identifier"),
        notification_reference=meta_doc.get("notification_reference"),
        notification_date=meta_doc.get("notification_date"),
        related_document_ids=meta_doc.get("related_document_ids") or [],
        licence=res_doc.get("licence", "Licence information not verified."),
        attribution=res_doc.get("source_attribution"),
        publication_date=res_doc.get("publication_date"),
        resource_status=str(res_doc.get("resource_status", "draft")),
        verification_status=str(res_doc.get("verification_status", "pending")),
        preview_available=bool(res_doc.get("preview_available", False)),
        download_available=bool(res_doc.get("download_available", False)),
        validation_report=meta_doc.get("validation_report"),
        version=res_doc.get("version"),
        created_at=res_doc.get("created_at", ""),
        updated_at=res_doc.get("updated_at", ""),
        verification_notes=None if public_only else meta_doc.get("verification_notes"),
    )


class ForestEnvironmentService:
    def list_categories(self) -> List[Dict[str, str]]:
        return [{"key": k, "label": v} for k, v in FOREST_ENV_CATEGORY_LABELS.items()]

    def _all_records(self, *, public_only: bool = True) -> List[ForestEnvDatasetRecord]:
        metas = {m["resource_id"]: m for m in firebase_service.list_documents(META_COL) if m.get("resource_id")}
        if not metas:
            return []
        res_docs = {d["id"]: d for d in firebase_service.list_documents("resources") if d.get("id") in metas}
        out: List[ForestEnvDatasetRecord] = []
        for rid, meta in metas.items():
            res = res_docs.get(rid)
            if not res:
                continue
            if public_only and (
                res.get("resource_status") != ResourceStatus.PUBLISHED.value
                or res.get("verification_status") != VerificationStatus.VERIFIED.value
            ):
                continue
            out.append(_merge_record(res, meta, public_only=public_only))
        out.sort(key=lambda r: r.updated_at, reverse=True)
        return out

    def get_dashboard_stats(self) -> ForestEnvDashboardStats:
        records = self._all_records(public_only=False)
        return ForestEnvDashboardStats(
            total_datasets=len(records),
            published_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.PUBLISHED.value),
            pending_verification=sum(1 for r in records if r.resource_status == ResourceStatus.PENDING_VERIFICATION.value),
            draft_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.DRAFT.value),
            forest_boundary_datasets=sum(
                1 for r in records if r.environment_category in (EnvironmentCategory.FOREST_BOUNDARIES, EnvironmentCategory.FOREST_ADMIN_BOUNDARIES)
            ),
            forest_cover_datasets=sum(1 for r in records if r.environment_category == EnvironmentCategory.FOREST_COVER),
            lulc_datasets=sum(1 for r in records if r.environment_category == EnvironmentCategory.LULC),
            protected_area_datasets=sum(
                1 for r in records if r.environment_category in (EnvironmentCategory.PROTECTED_AREAS, EnvironmentCategory.WILDLIFE_BIODIVERSITY)
            ),
            environmental_datasets=sum(1 for r in records if r.environment_category == EnvironmentCategory.ENVIRONMENTAL_DATA),
            uploaded_gis_files=sum(1 for r in records if r.storage_path),
            outdated_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.EXPIRED.value),
            unavailable_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.UNAVAILABLE.value),
        )

    def list_datasets(
        self,
        *,
        q: Optional[str] = None,
        environment_category: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        forest_division: Optional[str] = None,
        reference_year: Optional[str] = None,
        file_format: Optional[str] = None,
        department: Optional[str] = None,
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[ForestEnvDatasetRecord]:
        items = self._all_records(public_only=public_only)
        if environment_category:
            items = [r for r in items if r.environment_category.value == environment_category.strip().lower()]
        if state:
            items = [r for r in items if state.strip().lower() in str(r.state or r.geographic_coverage or "").lower()]
        if district:
            items = [r for r in items if district.strip().lower() in str(r.district or "").lower()]
        if forest_division:
            items = [r for r in items if forest_division.strip().lower() in str(r.forest_division or "").lower()]
        if reference_year:
            items = [r for r in items if str(r.reference_year or "") == reference_year.strip()]
        if file_format:
            items = [r for r in items if r.file_format.upper() == file_format.strip().upper()]
        if department:
            items = [r for r in items if department.strip().lower() in r.department.lower()]
        if q and q.strip():
            term = q.strip().lower()
            items = [
                r
                for r in items
                if term in r.title.lower()
                or term in r.description.lower()
                or term in str(r.forest_division or "").lower()
                or term in str(r.forest_range or "").lower()
                or term in str(r.state or "").lower()
                or term in str(r.district or "").lower()
            ]
        total = len(items)
        start = (page - 1) * page_size
        return PaginatedResponse.create(items=items[start : start + page_size], page=page, page_size=page_size, total_items=total)

    def list_states(self, *, public_only: bool = True) -> List[str]:
        return sorted({r.state for r in self._all_records(public_only=public_only) if r.state})

    def list_districts(self, *, state: Optional[str] = None, public_only: bool = True) -> List[str]:
        recs = self._all_records(public_only=public_only)
        if state:
            recs = [r for r in recs if str(r.state or "").lower() == state.strip().lower()]
        return sorted({r.district for r in recs if r.district})

    def get_dataset(self, resource_id: str, *, public_only: bool = True) -> ForestEnvDatasetRecord:
        meta = firebase_service.get_document(META_COL, resource_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Forest/Environment dataset not found.")
        res_doc = firebase_service.get_document("resources", resource_id)
        if not res_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catalogue resource not found.")
        if public_only and (
            res_doc.get("resource_status") != ResourceStatus.PUBLISHED.value
            or res_doc.get("verification_status") != VerificationStatus.VERIFIED.value
        ):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset is not published.")
        return _merge_record(res_doc, meta, public_only=public_only)

    def create_dataset(self, payload: ForestEnvDatasetCreate, user_id: str) -> ForestEnvDatasetRecord:
        _validate_safe_external_url(payload.official_source_website)
        _validate_safe_external_url(payload.source_url)
        if payload.original_download_url:
            _validate_safe_external_url(payload.original_download_url)

        cat = (
            ResourceCategory.FOREST_LAND_USE
            if payload.environment_category
            in (
                EnvironmentCategory.FOREST_BOUNDARIES,
                EnvironmentCategory.FOREST_COVER,
                EnvironmentCategory.LULC,
                EnvironmentCategory.FOREST_ADMIN_BOUNDARIES,
            )
            else ResourceCategory.ENVIRONMENTAL_DATA
        )

        res = catalogue_service.create_resource(
            CatalogueResourceCreate(
                title=payload.title,
                description=payload.description,
                category=cat,
                subcategory=payload.subcategory or payload.environment_category.value,
                country=payload.country,
                state=payload.state,
                district=payload.district,
                geographic_coverage=payload.geographic_coverage or payload.state or payload.country,
                source_id="manual-forest-env",
                source_agency=payload.source_name,
                department=payload.department,
                source_attribution=payload.attribution or f"{payload.source_name} ({payload.department})",
                original_url=payload.source_url,
                download_url=payload.original_download_url,
                download_origin=DownloadOrigin.EXTERNAL_OFFICIAL
                if payload.original_download_url
                else DownloadOrigin.METADATA_ONLY,
                download_available=bool(payload.original_download_url),
                preview_available=False,
                file_format=_map_format(payload.file_format),
                licence=payload.licence,
                tags=list({*payload.tags, payload.environment_category.value}),
                crs=payload.crs,
                publication_date=payload.publication_date,
                version="1.0",
            ),
            actor_uid=user_id,
        )

        if payload.submit_for_verification:
            catalogue_service.update_resource(
                res.id,
                CatalogueResourceUpdate(resource_status=ResourceStatus.PENDING_VERIFICATION),
                actor_uid=user_id,
            )

        meta_doc = {
            "resource_id": res.id,
            "environment_category": payload.environment_category.value,
            "forest_type": payload.forest_type,
            "protected_area_category": payload.protected_area_category,
            "boundary_legal_status": payload.boundary_legal_status.value if payload.boundary_legal_status else None,
            "organization": payload.organization,
            "source_name": payload.source_name,
            "official_source_website": payload.official_source_website,
            "raster_or_vector": payload.raster_or_vector,
            "geometry_type": payload.geometry_type,
            "spatial_resolution": payload.spatial_resolution,
            "crs": payload.crs,
            "bounding_box": payload.bounding_box,
            "forest_division": payload.forest_division,
            "forest_range": payload.forest_range,
            "forest_beat": payload.forest_beat,
            "reference_year": payload.reference_year,
            "classification_system": payload.classification_system,
            "official_identifier": payload.official_identifier,
            "notification_reference": payload.notification_reference,
            "notification_date": payload.notification_date,
            "related_document_ids": payload.related_document_ids,
            "verification_notes": payload.verification_notes,
            "original_filename": None,
            "storage_path": None,
            "validation_report": None,
        }
        firebase_service.set_document(META_COL, res.id, meta_doc)
        self._add_version(res.id, "1.0", None, None, None, user_id, "Initial manual dataset registration", "pending")
        return self.get_dataset(res.id, public_only=False)

    def update_dataset(self, resource_id: str, payload: ForestEnvDatasetUpdate, user_id: str) -> ForestEnvDatasetRecord:
        meta = firebase_service.get_document(META_COL, resource_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
        if payload.source_url:
            _validate_safe_external_url(payload.source_url)
        if payload.original_download_url:
            _validate_safe_external_url(payload.original_download_url)

        updated_res = catalogue_service.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                title=payload.title,
                description=payload.description,
                subcategory=payload.subcategory,
                department=payload.department,
                original_url=payload.source_url,
                download_url=payload.original_download_url,
                licence=payload.licence,
                source_attribution=payload.attribution,
                state=payload.state,
                district=payload.district,
                crs=payload.crs,
            ),
            actor_uid=user_id,
        )
        updates = payload.model_dump(exclude_unset=True, mode="json")
        for key in (
            "environment_category",
            "forest_type",
            "protected_area_category",
            "boundary_legal_status",
            "forest_division",
            "forest_range",
            "forest_beat",
            "reference_year",
            "classification_system",
            "spatial_resolution",
            "crs",
            "notification_reference",
            "notification_date",
            "related_document_ids",
            "verification_notes",
        ):
            if key in updates:
                meta[key] = updates[key]
        firebase_service.set_document(META_COL, resource_id, meta)
        self._add_version(
            resource_id,
            updated_res.version or "1.1",
            meta.get("original_filename"),
            meta.get("storage_path"),
            updated_res.file_size,
            user_id,
            payload.update_reason or "Manual metadata update",
            str(updated_res.verification_status.value),
        )
        return self.get_dataset(resource_id, public_only=False)

    async def upload_dataset_file(self, resource_id: str, file: UploadFile, user_id: str) -> ForestEnvDatasetRecord:
        meta = firebase_service.get_document(META_COL, resource_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
        filename = (file.filename or "dataset.geojson").replace("..", "").strip()
        lower = filename.lower()
        if any(lower.endswith(ext) for ext in BLOCKED_EXTENSIONS):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Executable files are blocked.")
        content = await file.read()
        if not content:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
        if len(content) > 50 * 1024 * 1024:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File exceeds 50 MB limit.")

        storage_path = f"forest-environment/{resource_id}/{filename}"
        uploaded_url = firebase_service.upload_bytes(
            storage_path, content, content_type=file.content_type or "application/octet-stream"
        )
        _FOREST_FILE_CACHE[resource_id] = content

        size_kb = max(1, round(len(content) / 1024))
        size_str = f"{size_kb} KB" if size_kb < 1024 else f"{round(size_kb / 1024, 2)} MB"
        ext = lower.rsplit(".", 1)[-1].upper() if "." in lower else "OTHER"

        report = self._inspect_bytes(ext, content)
        meta["original_filename"] = filename
        meta["storage_path"] = storage_path
        meta["validation_report"] = report
        if report.get("bbox"):
            meta["bounding_box"] = report["bbox"]
        if report.get("geometry_type"):
            meta["geometry_type"] = report["geometry_type"]
        firebase_service.set_document(META_COL, resource_id, meta)

        catalogue_service.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                download_url=uploaded_url,
                download_origin=DownloadOrigin.OFFICIAL_HOSTED,
                download_available=True,
                preview_available=bool(ext in {"GEOJSON", "JSON"}),
                file_format=_map_format(ext),
                file_size=size_str,
            ),
            actor_uid=user_id,
        )
        self._add_version(
            resource_id,
            f"v{len(self.list_versions(resource_id)) + 1}.0",
            filename,
            storage_path,
            size_str,
            user_id,
            f"Uploaded official file: {filename}",
            "pending",
        )
        return self.get_dataset(resource_id, public_only=False)

    def _inspect_bytes(self, ext: str, content: bytes) -> Dict[str, Any]:
        if ext in ("GEOJSON", "JSON"):
            try:
                parsed = json.loads(content.decode("utf-8"))
                features = parsed.get("features") if parsed.get("type") == "FeatureCollection" else [parsed]
                count = len(features) if isinstance(features, list) else 0
                bbox = None
                geom_type = None
                valid_geoms = True
                if isinstance(features, list) and features and shape is not None:
                    first_geom = features[0].get("geometry") if isinstance(features[0], dict) else None
                    if first_geom:
                        s = shape(first_geom)
                        geom_type = first_geom.get("type")
                        valid_geoms = bool(s.is_valid)
                        bbox = [round(v, 6) for v in s.bounds]
                return {
                    "is_valid": valid_geoms,
                    "format": ext,
                    "feature_count": count,
                    "geometry_type": geom_type,
                    "bbox": bbox,
                    "crs": "EPSG:4326",
                }
            except Exception as exc:
                return {"is_valid": False, "format": ext, "error": str(exc)}
        return {"is_valid": True, "format": ext, "note": "Binary/document file stored; structural validation only."}

    def validate_dataset(self, resource_id: str) -> ForestEnvDatasetRecord:
        meta = firebase_service.get_document(META_COL, resource_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
        raw = _FOREST_FILE_CACHE.get(resource_id)
        if raw and meta.get("original_filename"):
            ext = meta["original_filename"].rsplit(".", 1)[-1].upper()
            meta["validation_report"] = self._inspect_bytes(ext, raw)
            firebase_service.set_document(META_COL, resource_id, meta)
        return self.get_dataset(resource_id, public_only=False)

    def get_preview(self, resource_id: str, *, public_only: bool = True) -> Dict[str, Any]:
        rec = self.get_dataset(resource_id, public_only=public_only)
        raw = _FOREST_FILE_CACHE.get(resource_id)
        if not raw:
            return {
                "resource_id": resource_id,
                "format": rec.file_format,
                "preview_available": False,
                "geojson": None,
                "message": "No hosted GeoJSON bytes available for inline map preview.",
            }
        if rec.file_format.upper() in ("GEOJSON", "OTHER"):
            try:
                parsed = json.loads(raw.decode("utf-8"))
                return {
                    "resource_id": resource_id,
                    "format": rec.file_format,
                    "preview_available": True,
                    "geojson": parsed,
                    "message": "Loaded verified GeoJSON preview.",
                }
            except Exception:
                pass
        return {
            "resource_id": resource_id,
            "format": rec.file_format,
            "preview_available": False,
            "geojson": None,
            "message": f"Inline preview not available for {rec.file_format}.",
        }

    def verify_dataset(self, resource_id: str, user_id: str, notes: str = "Verified by administrator.") -> ForestEnvDatasetRecord:
        self.get_dataset(resource_id, public_only=False)
        catalogue_service.manual_verify(resource_id, VerificationStatus.VERIFIED, notes, actor_uid=user_id)
        return self.get_dataset(resource_id, public_only=False)

    def publish_dataset(self, resource_id: str, user_id: str) -> ForestEnvDatasetRecord:
        self.get_dataset(resource_id, public_only=False)
        catalogue_service.publish_resource(resource_id, actor_uid=user_id)
        return self.get_dataset(resource_id, public_only=False)

    def archive_dataset(self, resource_id: str, user_id: str) -> ForestEnvDatasetRecord:
        self.get_dataset(resource_id, public_only=False)
        catalogue_service.archive_resource(resource_id, actor_uid=user_id)
        return self.get_dataset(resource_id, public_only=False)

    def list_versions(self, resource_id: str) -> List[ForestEnvVersionRecord]:
        docs = [d for d in firebase_service.list_documents(VERSIONS_COL) if d.get("resource_id") == resource_id]
        docs.sort(key=lambda d: str(d.get("upload_date", "")), reverse=True)
        return [ForestEnvVersionRecord(**d) for d in docs]

    def _add_version(
        self,
        resource_id: str,
        version_label: str,
        original_filename: Optional[str],
        storage_path: Optional[str],
        file_size: Optional[str],
        uploaded_by: str,
        update_description: str,
        verification_status: str,
    ) -> None:
        vid = f"fver_{uuid4().hex[:12]}"
        rec = ForestEnvVersionRecord(
            version_id=vid,
            resource_id=resource_id,
            version_label=version_label,
            original_filename=original_filename,
            storage_path=storage_path,
            file_size=file_size,
            uploaded_by=uploaded_by,
            upload_date=_now_iso(),
            update_description=update_description,
            verification_status=verification_status,
        )
        firebase_service.set_document(VERSIONS_COL, vid, rec.model_dump())


forest_environment_service = ForestEnvironmentService()
