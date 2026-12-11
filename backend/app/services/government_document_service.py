import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import httpx
from app.core.exceptions import AppException, ForbiddenError, NotFoundError
from app.models.government_document import (
    DocumentAccessType,
    DocumentProcessingResult,
    GovernmentDocumentCreate,
    GovernmentDocumentImportResult,
    GovernmentDocumentImportRowError,
    GovernmentDocumentRecord,
    GovernmentDocumentUpdate,
)
from app.models.resource import (
    CatalogueResourceCreate,
    DownloadOrigin,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    VerificationStatus,
)
from app.services.firebase_service import firebase_service

COLLECTION = "resources"


def _to_doc_record(doc: Dict[str, Any]) -> Optional[GovernmentDocumentRecord]:
    if doc.get("category") != ResourceCategory.GOVERNMENT_DOCUMENT.value:
        return None
    meta = doc.get("government_document_metadata") or {}
    return GovernmentDocumentRecord(
        document_id=doc["id"],
        title=doc["title"],
        description=doc["description"],
        document_category=doc.get("subcategory") or meta.get("document_category", "reports"),
        document_type=meta.get("document_type", "Report"),
        document_number=meta.get("document_number"),
        subject=meta.get("subject"),
        keywords=doc.get("tags") or [],
        language=meta.get("language", "English"),
        government_level=meta.get("government_level", "Central"),
        ministry=meta.get("ministry"),
        department=doc.get("department"),
        organization=doc.get("organization"),
        issuing_authority=meta.get("issuing_authority"),
        state=doc.get("state"),
        district=doc.get("district"),
        publication_date=doc.get("publication_date"),
        effective_date=meta.get("effective_date"),
        expiry_date=meta.get("expiry_date"),
        document_year=meta.get("document_year"),
        edition=meta.get("edition"),
        version=meta.get("version", "1.0"),
        file_format=doc.get("file_format", "PDF"),
        file_name=doc.get("file_name"),
        file_size=doc.get("file_size"),
        page_count=meta.get("page_count"),
        checksum_sha256=doc.get("checksum"),
        source_id=doc["source_id"],
        source_agency=doc["source_agency"],
        original_url=doc["original_url"],
        authorized_download_url=doc.get("download_url"),
        storage_path=doc.get("storage_path"),
        licence=doc.get("licence", "Licence information not verified."),
        attribution=doc.get("source_attribution"),
        access_restrictions=doc.get("access_restrictions"),
        access_type=DocumentAccessType(meta.get("access_type", DocumentAccessType.OFFICIAL_EXTERNAL.value)),
        preview_available=bool(doc.get("preview_available", False)),
        download_available=bool(doc.get("download_available", False)),
        related_document_ids=meta.get("related_document_ids") or [],
        superseded_by=meta.get("superseded_by"),
        verification_status=doc.get("verification_status", "pending_verification"),
        resource_status=doc.get("resource_status", "draft"),
        availability_status=meta.get("availability_status", "unavailable"),
        ocr_status=meta.get("ocr_status", "not_processed"),
        text_extraction_status=meta.get("text_extraction_status", "not_processed"),
        last_verified_at=doc.get("last_verified_at"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


class GovernmentDocumentService:
    def list_documents(
        self,
        q: Optional[str] = None,
        document_category: Optional[str] = None,
        department: Optional[str] = None,
        ministry: Optional[str] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        language: Optional[str] = None,
        document_year: Optional[str] = None,
        source_id: Optional[str] = None,
        sort_by: str = "updated_at",
        public_only: bool = True,
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[GovernmentDocumentRecord], int]:
        docs = firebase_service.list_documents(COLLECTION)
        items: List[GovernmentDocumentRecord] = []
        for d in docs:
            rec = _to_doc_record(d)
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
                or (r.document_number and needle in r.document_number.lower())
                or (r.subject and needle in r.subject.lower())
                or any(needle in k.lower() for k in r.keywords)
                or (r.department and needle in r.department.lower())
                or (r.ministry and needle in r.ministry.lower())
            ]
        if document_category:
            dc = document_category.strip().lower()
            items = [r for r in items if dc in r.document_category.lower()]
        if department:
            dept = department.strip().lower()
            items = [r for r in items if r.department and dept in r.department.lower()]
        if ministry:
            min_s = ministry.strip().lower()
            items = [r for r in items if r.ministry and min_s in r.ministry.lower()]
        if state:
            st = state.strip().lower()
            items = [r for r in items if r.state and st in r.state.lower()]
        if district:
            dist = district.strip().lower()
            items = [r for r in items if r.district and dist in r.district.lower()]
        if language:
            lang = language.strip().lower()
            items = [r for r in items if lang in r.language.lower()]
        if document_year:
            yr = document_year.strip()
            items = [
                r
                for r in items
                if (r.document_year and yr in r.document_year)
                or (r.publication_date and yr in r.publication_date)
            ]
        if source_id:
            items = [r for r in items if r.source_id == source_id]

        if sort_by == "title":
            items.sort(key=lambda r: r.title.lower())
        elif sort_by == "publication_date":
            items.sort(key=lambda r: r.publication_date or "", reverse=True)
        else:
            items.sort(key=lambda r: r.updated_at, reverse=True)

        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_document(self, document_id: str, public_only: bool = True) -> GovernmentDocumentRecord:
        doc = firebase_service.get_document(COLLECTION, document_id)
        if not doc:
            raise NotFoundError("GovernmentDocument", document_id)
        rec = _to_doc_record(doc)
        if not rec:
            raise NotFoundError("GovernmentDocument", document_id)
        if public_only and (
            rec.resource_status != ResourceStatus.PUBLISHED.value
            or rec.verification_status != VerificationStatus.VERIFIED.value
        ):
            raise NotFoundError("GovernmentDocument", document_id)
        return rec

    def get_related_documents(self, document_id: str) -> List[GovernmentDocumentRecord]:
        rec = self.get_document(document_id, public_only=True)
        related: List[GovernmentDocumentRecord] = []
        for rel_id in rec.related_document_ids:
            try:
                related.append(self.get_document(rel_id, public_only=True))
            except NotFoundError:
                continue
        return related

    def create_document(
        self, payload: GovernmentDocumentCreate, actor_uid: str = "admin"
    ) -> GovernmentDocumentRecord:
        now = datetime.now(timezone.utc).isoformat()
        resource_id = f"doc-{uuid4().hex[:12]}"

        fmt_upper = payload.file_format.upper()
        primary_fmt = ResourceFormat[fmt_upper] if fmt_upper in ResourceFormat.__members__ else ResourceFormat.PDF

        res_create = CatalogueResourceCreate(
            title=payload.title,
            description=payload.description,
            category=ResourceCategory.GOVERNMENT_DOCUMENT,
            subcategory=payload.document_category,
            tags=payload.keywords,
            state=payload.state,
            district=payload.district,
            source_id=payload.source_id,
            source_agency=payload.source_agency,
            department=payload.department,
            organization=payload.organization,
            original_url=payload.original_url,
            download_url=payload.authorized_download_url,
            download_origin=(
                DownloadOrigin.OFFICIAL_HOSTED
                if payload.access_type == DocumentAccessType.AUTHORIZED_HOSTED
                else DownloadOrigin.EXTERNAL_OFFICIAL
            ),
            download_available=payload.download_available and payload.access_type != DocumentAccessType.RESTRICTED,
            preview_available=payload.preview_available and payload.access_type != DocumentAccessType.RESTRICTED,
            file_format=primary_fmt,
            file_name=payload.file_name,
            file_size=payload.file_size,
            storage_path=payload.storage_path,
            checksum=payload.checksum_sha256,
            publication_date=payload.publication_date,
            licence=payload.licence,
            source_attribution=payload.attribution,
            access_restrictions=payload.access_restrictions,
            resource_status=ResourceStatus.DRAFT,
        )

        doc_meta = {
            "document_category": payload.document_category,
            "document_type": payload.document_type,
            "document_number": payload.document_number,
            "subject": payload.subject,
            "issuing_authority": payload.issuing_authority,
            "government_level": payload.government_level,
            "ministry": payload.ministry,
            "language": payload.language,
            "effective_date": payload.effective_date,
            "expiry_date": payload.expiry_date,
            "document_year": payload.document_year,
            "edition": payload.edition,
            "version": payload.version,
            "page_count": payload.page_count,
            "related_document_ids": payload.related_document_ids,
            "superseded_by": payload.superseded_by,
            "access_type": payload.access_type.value,
            "availability_status": "unavailable",
            "ocr_status": "not_processed",
            "text_extraction_status": "not_processed",
        }

        record = {
            "id": resource_id,
            **res_create.model_dump(mode="json"),
            "verification_status": "pending_verification",
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
            "government_document_metadata": doc_meta,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return _to_doc_record(record)  # type: ignore[return-value]

    def update_document(
        self, document_id: str, payload: GovernmentDocumentUpdate
    ) -> GovernmentDocumentRecord:
        self.get_document(document_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, document_id)
        assert doc is not None
        updates = payload.model_dump(mode="json", exclude_unset=True)
        doc_meta = dict(doc.get("government_document_metadata") or {})

        meta_keys = {
            "document_category",
            "document_type",
            "document_number",
            "subject",
            "ministry",
            "language",
            "effective_date",
            "related_document_ids",
            "superseded_by",
            "access_type",
        }
        for k in list(updates.keys()):
            if k in meta_keys:
                doc_meta[k] = updates.pop(k)
        if "document_category" in doc_meta:
            doc["subcategory"] = doc_meta["document_category"]
        if "authorized_download_url" in updates:
            doc["download_url"] = updates.pop("authorized_download_url")
        doc.update(updates)
        doc["government_document_metadata"] = doc_meta
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, document_id, doc)
        return _to_doc_record(doc)  # type: ignore[return-value]

    def verify_document(self, document_id: str, status: str, notes: str, actor_uid: str) -> GovernmentDocumentRecord:
        self.get_document(document_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, document_id)
        assert doc is not None
        now = datetime.now(timezone.utc).isoformat()
        doc["verification_status"] = status
        doc["verification_notes"] = notes
        doc["verified_by"] = actor_uid
        doc["last_verified_at"] = now
        doc["updated_at"] = now
        if status == VerificationStatus.VERIFIED.value and doc.get("resource_status") == ResourceStatus.DRAFT.value:
            doc["resource_status"] = ResourceStatus.VERIFIED.value
        firebase_service.set_document(COLLECTION, document_id, doc)
        return _to_doc_record(doc)  # type: ignore[return-value]

    def set_publish_state(self, document_id: str, publish: bool) -> GovernmentDocumentRecord:
        rec = self.get_document(document_id, public_only=False)
        if publish and rec.verification_status != VerificationStatus.VERIFIED.value:
            raise ForbiddenError("Document must be verified before publishing.")
        doc = firebase_service.get_document(COLLECTION, document_id)
        assert doc is not None
        doc["resource_status"] = ResourceStatus.PUBLISHED.value if publish else ResourceStatus.DRAFT.value
        doc["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, document_id, doc)
        return _to_doc_record(doc)  # type: ignore[return-value]

    def process_document(self, document_id: str) -> DocumentProcessingResult:
        """Report honest OCR / text-extraction status based on installed PDF/OCR libraries."""
        self.get_document(document_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, document_id)
        assert doc is not None
        now = datetime.now(timezone.utc).isoformat()

        has_pymupdf = False
        try:
            import fitz  # type: ignore[import-not-found] # noqa: F401
            has_pymupdf = True
        except ImportError:
            has_pymupdf = False

        doc_meta = dict(doc.get("government_document_metadata") or {})
        if not has_pymupdf:
            doc_meta["ocr_status"] = "not_configured"
            doc_meta["text_extraction_status"] = "not_configured"
            msg = "PyMuPDF / Tesseract OCR not installed in this runtime; original document remains authoritative."
        else:
            doc_meta["ocr_status"] = "ready"
            doc_meta["text_extraction_status"] = "ready"
            msg = "PDF extraction runtime ready."

        doc["government_document_metadata"] = doc_meta
        doc["updated_at"] = now
        firebase_service.set_document(COLLECTION, document_id, doc)

        return DocumentProcessingResult(
            document_id=document_id,
            ocr_status=doc_meta["ocr_status"],
            text_extraction_status=doc_meta["text_extraction_status"],
            method="pymupdf_tesseract" if has_pymupdf else "none",
            message=msg,
            processed_at=now,
        )

    async def check_availability(self, document_id: str) -> GovernmentDocumentRecord:
        rec = self.get_document(document_id, public_only=False)
        doc = firebase_service.get_document(COLLECTION, document_id)
        assert doc is not None
        target = str(rec.authorized_download_url or rec.original_url)
        reachable = False
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=10.0) as client:
                resp = await client.head(target)
                reachable = 200 <= resp.status_code < 400
        except Exception:
            reachable = False

        doc_meta = dict(doc.get("government_document_metadata") or {})
        doc_meta["availability_status"] = "available" if reachable else "unavailable"
        doc["government_document_metadata"] = doc_meta
        doc["last_verified_at"] = datetime.now(timezone.utc).isoformat()
        doc["updated_at"] = doc["last_verified_at"]
        firebase_service.set_document(COLLECTION, document_id, doc)
        return _to_doc_record(doc)  # type: ignore[return-value]

    def import_metadata(
        self, filename: str, raw_bytes: bytes, dry_run: bool = True, actor_uid: str = "admin"
    ) -> GovernmentDocumentImportResult:
        lower = filename.lower()
        rows: List[Dict[str, Any]] = []
        if lower.endswith(".csv"):
            reader = csv.DictReader(io.StringIO(raw_bytes.decode("utf-8", errors="replace")))
            rows = [dict(r) for r in reader]
        elif lower.endswith(".json"):
            parsed = json.loads(raw_bytes.decode("utf-8"))
            rows = parsed if isinstance(parsed, list) else parsed.get("documents", [])
        else:
            raise AppException("UNSUPPORTED_IMPORT_FORMAT", "Import supports CSV or JSON metadata files.", 422)

        errors: List[GovernmentDocumentImportRowError] = []
        valid_payloads: List[GovernmentDocumentCreate] = []
        seen_urls = set()

        for idx, row in enumerate(rows, start=1):
            title = (row.get("title") or "").strip()
            orig_url = (row.get("original_url") or "").strip()
            if not title:
                errors.append(GovernmentDocumentImportRowError(row_number=idx, reason="Missing required 'title'."))
                continue
            if not orig_url:
                errors.append(GovernmentDocumentImportRowError(row_number=idx, title=title, reason="Missing required 'original_url'."))
                continue
            if orig_url.lower() in seen_urls:
                errors.append(GovernmentDocumentImportRowError(row_number=idx, title=title, reason="Duplicate original_url in import file."))
                continue

            try:
                payload = GovernmentDocumentCreate(
                    title=title,
                    description=(row.get("description") or title).strip(),
                    document_category=row.get("document_category") or "reports",
                    document_type=row.get("document_type") or "Report",
                    document_number=row.get("document_number") or None,
                    department=row.get("department") or None,
                    ministry=row.get("ministry") or None,
                    state=row.get("state") or None,
                    publication_date=row.get("publication_date") or None,
                    original_url=orig_url,
                    source_agency=row.get("source_agency") or "Government of India",
                    licence=row.get("licence") or "Licence information not verified.",
                )
                seen_urls.add(orig_url.lower())
                valid_payloads.append(payload)
            except Exception as exc:
                errors.append(GovernmentDocumentImportRowError(row_number=idx, title=title, reason=str(exc)))

        imported_count = 0
        if not dry_run:
            for item in valid_payloads:
                self.create_document(item, actor_uid=actor_uid)
                imported_count += 1

        return GovernmentDocumentImportResult(
            dry_run=dry_run,
            total_rows=len(rows),
            valid_count=len(valid_payloads),
            imported_count=imported_count,
            rejected_count=len(errors),
            errors=errors,
            preview_items=[p.model_dump(mode="json") for p in valid_payloads[:20]],
        )


government_document_service = GovernmentDocumentService()
