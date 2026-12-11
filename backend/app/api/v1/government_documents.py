from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from pydantic import BaseModel
from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.security import require_admin
from app.models.common import PaginatedResponse
from app.models.government_document import (
    GOVERNMENT_DOCUMENT_CATEGORIES,
    DocumentAccessType,
    DocumentProcessingResult,
    GovernmentDocumentCreate,
    GovernmentDocumentImportResult,
    GovernmentDocumentRecord,
    GovernmentDocumentUpdate,
)
from app.services.government_document_service import government_document_service
from app.services.source_service import source_service

public_router = APIRouter(prefix="/government-documents", tags=["Government Documents"])
admin_router = APIRouter(
    prefix="/admin/government-documents",
    tags=["Admin Government Documents"],
    dependencies=[Depends(require_admin)],
)


class DocumentVerifyRequest(BaseModel):
    status: str = "verified"
    notes: str = "Verified by administrator."


@public_router.get("", response_model=PaginatedResponse[GovernmentDocumentRecord])
async def list_government_documents(
    q: Optional[str] = Query(default=None),
    document_category: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    ministry: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    language: Optional[str] = Query(default=None),
    document_year: Optional[str] = Query(default=None),
    source_id: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = government_document_service.list_documents(
        q=q,
        document_category=document_category,
        department=department,
        ministry=ministry,
        state=state,
        district=district,
        language=language,
        document_year=document_year,
        source_id=source_id,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/search", response_model=PaginatedResponse[GovernmentDocumentRecord])
async def search_government_documents(
    q: Optional[str] = Query(default=None),
    document_category: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    ministry: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    language: Optional[str] = Query(default=None),
    document_year: Optional[str] = Query(default=None),
    sort_by: str = Query(default="updated_at", pattern="^(updated_at|publication_date|title)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
):
    items, total = government_document_service.list_documents(
        q=q,
        document_category=document_category,
        department=department,
        ministry=ministry,
        state=state,
        district=district,
        language=language,
        document_year=document_year,
        sort_by=sort_by,
        public_only=True,
        page=page,
        page_size=page_size,
    )
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@public_router.get("/categories")
async def list_document_categories():
    return GOVERNMENT_DOCUMENT_CATEGORIES


@public_router.get("/departments")
async def list_document_departments():
    sources = source_service.list_sources(active_only=True)
    return [{"source_id": s.id, "name": s.name, "department": s.department} for s in sources]


@public_router.get("/{document_id}", response_model=GovernmentDocumentRecord)
async def get_government_document(document_id: str):
    return government_document_service.get_document(document_id, public_only=True)


@public_router.get("/{document_id}/preview")
async def preview_government_document(document_id: str):
    rec = government_document_service.get_document(document_id, public_only=True)
    if rec.access_type == DocumentAccessType.RESTRICTED:
        raise ForbiddenError("Preview is disabled for restricted documents.")
    if not rec.preview_available:
        raise NotFoundError("DocumentPreview", document_id)
    return {
        "document_id": rec.document_id,
        "title": rec.title,
        "file_format": rec.file_format,
        "preview_url": str(rec.authorized_download_url or rec.original_url),
        "page_count": rec.page_count,
    }


@public_router.get("/{document_id}/related", response_model=List[GovernmentDocumentRecord])
async def get_related_documents(document_id: str):
    return government_document_service.get_related_documents(document_id)


# --- Admin Endpoints ---


@admin_router.get("", response_model=PaginatedResponse[GovernmentDocumentRecord])
async def admin_list_government_documents(
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
):
    items, total = government_document_service.list_documents(q=q, public_only=False, page=page, page_size=page_size)
    return PaginatedResponse.create(items=items, page=page, page_size=page_size, total_items=total)


@admin_router.get("/{document_id}", response_model=GovernmentDocumentRecord)
async def admin_get_government_document(document_id: str):
    return government_document_service.get_document(document_id, public_only=False)


@admin_router.post("", response_model=GovernmentDocumentRecord, status_code=status.HTTP_201_CREATED)
async def admin_create_government_document(
    payload: GovernmentDocumentCreate,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return government_document_service.create_document(payload, actor_uid=actor["uid"])


@admin_router.put("/{document_id}", response_model=GovernmentDocumentRecord)
async def admin_update_government_document(document_id: str, payload: GovernmentDocumentUpdate):
    return government_document_service.update_document(document_id, payload)


@admin_router.post("/import", response_model=GovernmentDocumentImportResult)
async def admin_import_government_documents(
    file: UploadFile = File(...),
    dry_run: bool = Query(default=True),
    actor: Dict[str, Any] = Depends(require_admin),
):
    data = await file.read()
    return government_document_service.import_metadata(
        filename=file.filename or "import.csv",
        raw_bytes=data,
        dry_run=dry_run,
        actor_uid=actor["uid"],
    )


@admin_router.post("/{document_id}/verify", response_model=GovernmentDocumentRecord)
async def admin_verify_government_document(
    document_id: str,
    payload: DocumentVerifyRequest,
    actor: Dict[str, Any] = Depends(require_admin),
):
    return government_document_service.verify_document(document_id, payload.status, payload.notes, actor["uid"])


@admin_router.post("/{document_id}/publish", response_model=GovernmentDocumentRecord)
async def admin_publish_government_document(document_id: str):
    return government_document_service.set_publish_state(document_id, publish=True)


@admin_router.post("/{document_id}/unpublish", response_model=GovernmentDocumentRecord)
async def admin_unpublish_government_document(document_id: str):
    return government_document_service.set_publish_state(document_id, publish=False)


@admin_router.post("/{document_id}/process", response_model=DocumentProcessingResult)
async def admin_process_government_document(document_id: str):
    return government_document_service.process_document(document_id)


@admin_router.post("/{document_id}/availability-check", response_model=GovernmentDocumentRecord)
async def admin_check_document_availability(document_id: str):
    return await government_document_service.check_availability(document_id)
