import csv
from datetime import datetime, timezone
import io
import json
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status

from app.models.common import PaginatedResponse
from app.models.data_gov_in import (
    DATA_GOV_IN_CATEGORIES,
    BulkImportRequest,
    BulkImportResult,
    DataGovInDashboardStats,
    DataGovInDatasetCreate,
    DataGovInDatasetRecord,
    DataGovInDatasetUpdate,
    DataGovInVersionRecord,
    DatasetPreviewResponse,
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
from app.services.government_connector_service import _validate_safe_external_url

META_COL = "data_gov_in_metadata"
VERSIONS_COL = "data_gov_in_versions"
IMPORT_HISTORY_COL = "data_gov_in_import_history"
CUSTOM_CATS_COL = "data_gov_in_categories"

GIS_FORMATS = {"SHP", "GEOJSON", "KML", "KMZ", "GPKG", "GEOTIFF", "TIFF", "DEM"}
BLOCKED_EXTENSIONS = {".exe", ".bat", ".cmd", ".sh", ".ps1", ".msi", ".dll", ".vbs", ".js"}

# In-memory buffer for real uploaded file previews when running without GCS/Firebase Storage credentials
_UPLOADED_BYTES_CACHE: Dict[str, bytes] = {}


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
        "JSON": ResourceFormat.OTHER,
        "XML": ResourceFormat.OTHER,
        "ZIP": ResourceFormat.OTHER,
    }
    return mapping.get(normalized, ResourceFormat.OTHER)


def _merge_record(res_doc: Dict[str, Any], meta_doc: Dict[str, Any], public_only: bool) -> DataGovInDatasetRecord:
    return DataGovInDatasetRecord(
        dataset_id=res_doc["id"],
        resource_id=res_doc["id"],
        title=res_doc["title"],
        slug=res_doc.get("slug"),
        description=res_doc["description"],
        dataset_category=meta_doc.get("dataset_category", "Other Government Data"),
        subcategory=res_doc.get("subcategory"),
        publishing_department=meta_doc.get("publishing_department") or res_doc.get("department") or res_doc.get("source_agency", ""),
        ministry_or_organization=meta_doc.get("ministry_or_organization"),
        dataset_identifier=meta_doc.get("dataset_identifier"),
        official_dataset_url=meta_doc.get("official_dataset_url") or res_doc.get("original_url", ""),
        official_download_url=res_doc.get("download_url") if res_doc.get("download_origin") != DownloadOrigin.OFFICIAL_HOSTED.value else None,
        hosted_download_url=res_doc.get("download_url") if res_doc.get("download_origin") == DownloadOrigin.OFFICIAL_HOSTED.value else None,
        storage_path=meta_doc.get("storage_path"),
        original_filename=meta_doc.get("original_filename"),
        file_format=str(res_doc.get("file_format", "CSV")),
        file_size=res_doc.get("file_size"),
        state=res_doc.get("state"),
        district=res_doc.get("district"),
        geographic_coverage=res_doc.get("geographic_coverage"),
        crs=res_doc.get("crs"),
        is_gis_compatible=bool(meta_doc.get("is_gis_compatible", False)),
        licence=res_doc.get("licence", "Government Open Data License - India (GODL)"),
        attribution=res_doc.get("source_attribution"),
        original_publication_date=meta_doc.get("original_publication_date") or res_doc.get("publication_date"),
        original_update_date=meta_doc.get("original_update_date"),
        registration_date=meta_doc.get("registration_date") or res_doc.get("created_at", ""),
        resource_status=str(res_doc.get("resource_status", "draft")),
        verification_status=str(res_doc.get("verification_status", "pending")),
        preview_available=bool(res_doc.get("preview_available", False)),
        download_available=bool(res_doc.get("download_available", False)),
        version=res_doc.get("version"),
        verification_notes=None if public_only else meta_doc.get("source_verification_notes"),
    )


class DataGovInService:
    def list_categories(self) -> List[str]:
        custom = [str(d.get("name")) for d in firebase_service.list_documents(CUSTOM_CATS_COL) if d.get("name")]
        seen = set(DATA_GOV_IN_CATEGORIES)
        merged = list(DATA_GOV_IN_CATEGORIES)
        for c in custom:
            if c not in seen:
                seen.add(c)
                merged.append(c)
        return merged

    def add_category(self, name: str) -> List[str]:
        clean = name.strip()
        if not clean:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Category name is required.")
        cat_id = f"dcat_{uuid4().hex[:10]}"
        firebase_service.set_document(CUSTOM_CATS_COL, cat_id, {"id": cat_id, "name": clean, "created_at": _now_iso()})
        return self.list_categories()

    def list_departments(self, *, public_only: bool = True) -> List[str]:
        records = self._all_records(public_only=public_only)
        depts = sorted({r.publishing_department for r in records if r.publishing_department})
        return depts

    def _all_records(self, *, public_only: bool = True) -> List[DataGovInDatasetRecord]:
        metas = {m["resource_id"]: m for m in firebase_service.list_documents(META_COL) if m.get("resource_id")}
        if not metas:
            return []
        res_docs = {d["id"]: d for d in firebase_service.list_documents("resources") if d.get("id") in metas}
        out: List[DataGovInDatasetRecord] = []
        for rid, meta in metas.items():
            res = res_docs.get(rid)
            if not res:
                continue
            if public_only:
                if (
                    res.get("resource_status") != ResourceStatus.PUBLISHED.value
                    or res.get("verification_status") != VerificationStatus.VERIFIED.value
                ):
                    continue
            out.append(_merge_record(res, meta, public_only=public_only))
        out.sort(key=lambda r: r.registration_date, reverse=True)
        return out

    def get_dashboard_stats(self) -> DataGovInDashboardStats:
        records = self._all_records(public_only=False)
        return DataGovInDashboardStats(
            total_datasets=len(records),
            published_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.PUBLISHED.value),
            pending_verification=sum(1 for r in records if r.resource_status == ResourceStatus.PENDING_VERIFICATION.value),
            draft_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.DRAFT.value),
            rejected_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.REJECTED.value),
            outdated_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.EXPIRED.value),
            unavailable_datasets=sum(1 for r in records if r.resource_status == ResourceStatus.UNAVAILABLE.value),
            total_uploaded_files=sum(1 for r in records if r.storage_path),
        )

    def list_datasets(
        self,
        *,
        q: Optional[str] = None,
        category: Optional[str] = None,
        department: Optional[str] = None,
        state: Optional[str] = None,
        file_format: Optional[str] = None,
        publication_year: Optional[str] = None,
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedResponse[DataGovInDatasetRecord]:
        items = self._all_records(public_only=public_only)
        if category:
            items = [r for r in items if r.dataset_category.lower() == category.strip().lower()]
        if department:
            items = [r for r in items if department.strip().lower() in r.publishing_department.lower()]
        if state:
            items = [r for r in items if state.strip().lower() in str(r.state or r.geographic_coverage or "").lower()]
        if file_format:
            items = [r for r in items if r.file_format.upper() == file_format.strip().upper()]
        if publication_year:
            items = [r for r in items if str(r.original_publication_date or "").startswith(publication_year.strip())]
        if q and q.strip():
            term = q.strip().lower()
            items = [
                r
                for r in items
                if term in r.title.lower()
                or term in r.description.lower()
                or term in r.publishing_department.lower()
                or term in str(r.dataset_identifier or "").lower()
            ]
        total = len(items)
        start = (page - 1) * page_size
        return PaginatedResponse.create(items=items[start : start + page_size], page=page, page_size=page_size, total_items=total)

    def get_dataset(self, dataset_id: str, *, public_only: bool = True) -> DataGovInDatasetRecord:
        meta = firebase_service.get_document(META_COL, dataset_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data.gov.in dataset not found.")
        res_doc = firebase_service.get_document("resources", dataset_id)
        if not res_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catalogue resource not found.")
        if public_only and (
            res_doc.get("resource_status") != ResourceStatus.PUBLISHED.value
            or res_doc.get("verification_status") != VerificationStatus.VERIFIED.value
        ):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset is not published.")
        return _merge_record(res_doc, meta, public_only=public_only)

    def create_dataset(self, payload: DataGovInDatasetCreate, user_id: str) -> DataGovInDatasetRecord:
        _validate_safe_external_url(payload.official_dataset_url)
        if payload.official_download_url:
            _validate_safe_external_url(payload.official_download_url)

        fmt_upper = payload.file_format.strip().upper()
        is_gis = fmt_upper in GIS_FORMATS
        cat = ResourceCategory.GIS_DATA if is_gis else ResourceCategory.GOVERNMENT_DOCUMENT

        res = catalogue_service.create_resource(
            CatalogueResourceCreate(
                title=payload.title,
                description=payload.description,
                category=cat,
                subcategory=payload.subcategory or payload.dataset_category,
                country=payload.country,
                state=payload.state,
                district=payload.district,
                geographic_coverage=payload.geographic_coverage or payload.state or payload.country,
                source_id="src-datagovin",
                source_agency="Data.gov.in (OGD India)",
                department=payload.publishing_department,
                source_attribution=payload.source_attribution or f"{payload.publishing_department} via Data.gov.in",
                original_url=payload.official_dataset_url,
                download_url=payload.official_download_url,
                download_origin=DownloadOrigin.EXTERNAL_OFFICIAL if payload.official_download_url else DownloadOrigin.METADATA_ONLY,
                download_available=bool(payload.official_download_url),
                preview_available=False,
                file_format=_map_format(payload.file_format),
                file_size=payload.file_size,
                licence=payload.licence,
                tags=list({*payload.tags, *payload.keywords, "data.gov.in"}),
                crs=payload.crs,
                publication_date=payload.original_publication_date,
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

        now = _now_iso()
        meta_doc = {
            "resource_id": res.id,
            "dataset_identifier": payload.dataset_identifier,
            "official_dataset_url": payload.official_dataset_url,
            "publishing_department": payload.publishing_department,
            "ministry_or_organization": payload.ministry_or_organization,
            "dataset_category": payload.dataset_category,
            "original_publication_date": payload.original_publication_date,
            "original_update_date": payload.original_update_date,
            "registration_date": now,
            "source_verification_notes": payload.verification_notes,
            "original_filename": None,
            "storage_path": None,
            "upload_date": None,
            "is_gis_compatible": is_gis,
        }
        firebase_service.set_document(META_COL, res.id, meta_doc)
        self._add_version(res.id, "1.0", None, None, payload.file_size, user_id, "Initial manual dataset registration", "pending")
        return self.get_dataset(res.id, public_only=False)

    def update_dataset(self, dataset_id: str, payload: DataGovInDatasetUpdate, user_id: str) -> DataGovInDatasetRecord:
        meta = firebase_service.get_document(META_COL, dataset_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
        if payload.official_dataset_url:
            _validate_safe_external_url(payload.official_dataset_url)
        if payload.official_download_url:
            _validate_safe_external_url(payload.official_download_url)

        res_updates = CatalogueResourceUpdate(
            title=payload.title,
            description=payload.description,
            subcategory=payload.subcategory or payload.dataset_category,
            department=payload.publishing_department,
            state=payload.state,
            district=payload.district,
            geographic_coverage=payload.geographic_coverage,
            original_url=payload.official_dataset_url,
            download_url=payload.official_download_url,
            licence=payload.licence,
            source_attribution=payload.source_attribution,
            crs=payload.crs,
            publication_date=payload.original_publication_date,
        )
        updated_res = catalogue_service.update_resource(dataset_id, res_updates, actor_uid=user_id)

        for field in (
            "dataset_identifier",
            "official_dataset_url",
            "publishing_department",
            "ministry_or_organization",
            "dataset_category",
            "original_publication_date",
            "original_update_date",
            "verification_notes",
        ):
            val = getattr(payload, field, None)
            if val is not None:
                target_key = "source_verification_notes" if field == "verification_notes" else field
                meta[target_key] = val
        firebase_service.set_document(META_COL, dataset_id, meta)
        self._add_version(
            dataset_id,
            updated_res.version or "1.1",
            meta.get("original_filename"),
            meta.get("storage_path"),
            updated_res.file_size,
            user_id,
            payload.update_reason or "Manual metadata update",
            str(updated_res.verification_status.value),
        )
        return self.get_dataset(dataset_id, public_only=False)

    async def upload_dataset_file(self, dataset_id: str, file: UploadFile, user_id: str) -> DataGovInDatasetRecord:
        meta = firebase_service.get_document(META_COL, dataset_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dataset not found.")
        filename = (file.filename or "dataset.csv").replace("..", "").strip()
        lower = filename.lower()
        if any(lower.endswith(ext) for ext in BLOCKED_EXTENSIONS):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Executable or script files are blocked for security.")

        content = await file.read()
        if not content:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
        if len(content) > 50 * 1024 * 1024:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="File exceeds 50 MB limit.")

        storage_path = f"data-gov-in/{dataset_id}/{filename}"
        uploaded_url = firebase_service.upload_bytes(
            storage_path, content, content_type=file.content_type or "application/octet-stream"
        )
        _UPLOADED_BYTES_CACHE[dataset_id] = content

        size_kb = max(1, round(len(content) / 1024))
        size_str = f"{size_kb} KB" if size_kb < 1024 else f"{round(size_kb / 1024, 2)} MB"
        ext = lower.rsplit(".", 1)[-1].upper() if "." in lower else "OTHER"
        preview_ok = ext in {"CSV", "JSON", "GEOJSON"}

        meta["original_filename"] = filename
        meta["storage_path"] = storage_path
        meta["upload_date"] = _now_iso()
        meta["is_gis_compatible"] = ext in GIS_FORMATS
        firebase_service.set_document(META_COL, dataset_id, meta)

        catalogue_service.update_resource(
            dataset_id,
            CatalogueResourceUpdate(
                download_url=uploaded_url,
                download_origin=DownloadOrigin.OFFICIAL_HOSTED,
                download_available=True,
                preview_available=preview_ok,
                file_format=_map_format(ext),
                file_size=size_str,
            ),
            actor_uid=user_id,
        )
        self._add_version(
            dataset_id,
            f"v{len(self.list_versions(dataset_id)) + 1}.0",
            filename,
            storage_path,
            size_str,
            user_id,
            f"Uploaded official file: {filename}",
            "pending",
        )
        return self.get_dataset(dataset_id, public_only=False)

    def get_preview(self, dataset_id: str, *, public_only: bool = True) -> DatasetPreviewResponse:
        rec = self.get_dataset(dataset_id, public_only=public_only)
        raw = _UPLOADED_BYTES_CACHE.get(dataset_id)
        if not raw:
            return DatasetPreviewResponse(
                dataset_id=dataset_id,
                format=rec.file_format,
                preview_available=False,
                message="No hosted file bytes cached for inline preview; use the official download or source URL.",
            )
        fmt = rec.file_format.upper()
        if fmt == "CSV":
            text = raw.decode("utf-8", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            rows = []
            for idx, row in enumerate(reader):
                if idx >= 50:
                    break
                rows.append(dict(row))
            return DatasetPreviewResponse(
                dataset_id=dataset_id,
                format="CSV",
                preview_available=True,
                columns=list(reader.fieldnames or []),
                rows=rows,
                message=f"Showing first {len(rows)} row(s) of uploaded CSV.",
            )
        if fmt in ("GEOJSON", "JSON", "OTHER"):
            try:
                parsed = json.loads(raw.decode("utf-8"))
                return DatasetPreviewResponse(
                    dataset_id=dataset_id,
                    format=fmt,
                    preview_available=True,
                    json_preview=parsed,
                    message="Parsed uploaded JSON/GeoJSON file.",
                )
            except Exception:
                pass
        return DatasetPreviewResponse(
            dataset_id=dataset_id,
            format=fmt,
            preview_available=False,
            message=f"Inline preview not available for {fmt}; download the hosted file.",
        )

    def verify_dataset(self, dataset_id: str, user_id: str, notes: str = "Verified by administrator.") -> DataGovInDatasetRecord:
        self.get_dataset(dataset_id, public_only=False)
        catalogue_service.manual_verify(
            dataset_id, VerificationStatus.VERIFIED, notes, actor_uid=user_id
        )
        return self.get_dataset(dataset_id, public_only=False)

    def publish_dataset(self, dataset_id: str, user_id: str) -> DataGovInDatasetRecord:
        self.get_dataset(dataset_id, public_only=False)
        catalogue_service.publish_resource(dataset_id, actor_uid=user_id)
        return self.get_dataset(dataset_id, public_only=False)

    def archive_dataset(self, dataset_id: str, user_id: str) -> DataGovInDatasetRecord:
        self.get_dataset(dataset_id, public_only=False)
        catalogue_service.archive_resource(dataset_id, actor_uid=user_id)
        return self.get_dataset(dataset_id, public_only=False)

    def bulk_import(self, payload: BulkImportRequest, user_id: str) -> BulkImportResult:
        existing_ids = {
            str(m.get("dataset_identifier")).strip().lower()
            for m in firebase_service.list_documents(META_COL)
            if m.get("dataset_identifier")
        }
        seen_in_batch = set()
        errors: List[str] = []
        valid_rows: List[Dict[str, Any]] = []
        created_ids: List[str] = []

        for idx, row in enumerate(payload.rows):
            title = str(row.get("title") or "").strip()
            url = str(row.get("official_dataset_url") or "").strip()
            dept = str(row.get("publishing_department") or "").strip()
            ident = str(row.get("dataset_identifier") or "").strip()

            if not title or not url or not dept:
                errors.append(f"Row {idx + 1}: title, official_dataset_url, and publishing_department are required.")
                continue
            try:
                _validate_safe_external_url(url)
            except HTTPException as exc:
                errors.append(f"Row {idx + 1}: {exc.detail}")
                continue
            if ident:
                low = ident.lower()
                if low in existing_ids or low in seen_in_batch:
                    errors.append(f"Row {idx + 1}: duplicate dataset_identifier '{ident}'.")
                    continue
                seen_in_batch.add(low)
            valid_rows.append(row)

        if not payload.dry_run:
            for row in valid_rows:
                rec = self.create_dataset(
                    DataGovInDatasetCreate(
                        title=str(row["title"]).strip(),
                        description=str(row.get("description") or row["title"]).strip(),
                        dataset_category=str(row.get("dataset_category") or "Other Government Data").strip(),
                        official_dataset_url=str(row["official_dataset_url"]).strip(),
                        dataset_identifier=str(row["dataset_identifier"]).strip() if row.get("dataset_identifier") else None,
                        publishing_department=str(row["publishing_department"]).strip(),
                        file_format=str(row.get("file_format") or "CSV").strip(),
                        licence=str(row.get("licence") or "Government Open Data License - India (GODL)").strip(),
                        state=str(row["state"]).strip() if row.get("state") else None,
                        district=str(row["district"]).strip() if row.get("district") else None,
                        original_publication_date=str(row["original_publication_date"]).strip()
                        if row.get("original_publication_date")
                        else None,
                        submit_for_verification=payload.submit_for_verification,
                    ),
                    user_id=user_id,
                )
                created_ids.append(rec.dataset_id)

        import_id = f"dgi_imp_{uuid4().hex[:12]}"
        result = BulkImportResult(
            import_id=import_id,
            filename=payload.filename,
            dry_run=payload.dry_run,
            total_rows=len(payload.rows),
            valid_count=len(valid_rows),
            imported_count=len(created_ids),
            rejected_count=len(errors),
            errors=errors,
            preview_rows=valid_rows[:20],
            created_dataset_ids=created_ids,
            created_at=_now_iso(),
        )
        if not payload.dry_run:
            firebase_service.set_document(IMPORT_HISTORY_COL, import_id, result.model_dump())
        return result

    def list_import_history(self) -> List[BulkImportResult]:
        docs = firebase_service.list_documents(IMPORT_HISTORY_COL)
        docs.sort(key=lambda d: str(d.get("created_at", "")), reverse=True)
        return [BulkImportResult(**d) for d in docs]

    def list_versions(self, dataset_id: str) -> List[DataGovInVersionRecord]:
        docs = [d for d in firebase_service.list_documents(VERSIONS_COL) if d.get("dataset_id") == dataset_id]
        docs.sort(key=lambda d: str(d.get("upload_date", "")), reverse=True)
        return [DataGovInVersionRecord(**d) for d in docs]

    def _add_version(
        self,
        dataset_id: str,
        version_label: str,
        original_filename: Optional[str],
        storage_path: Optional[str],
        file_size: Optional[str],
        uploaded_by: str,
        update_description: str,
        verification_status: str,
    ) -> None:
        vid = f"dver_{uuid4().hex[:12]}"
        rec = DataGovInVersionRecord(
            version_id=vid,
            dataset_id=dataset_id,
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


data_gov_in_service = DataGovInService()
