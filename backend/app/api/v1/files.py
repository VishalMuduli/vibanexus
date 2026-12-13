from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from typing import Any, Dict, List, Optional

from app.core.security import require_admin, require_super_admin
from app.models.file_storage import (
    FileUploadLogRecord,
    FileValidationReport,
    ResourceFileRecord,
    ResourceFileUpdate,
    StorageSettingsConfig,
    StorageSummaryResponse,
)
from app.services.file_storage_service import file_storage_service

admin_router = APIRouter(
    prefix="/admin/files",
    tags=["Admin File Upload & Storage"],
    dependencies=[Depends(require_admin)],
)


@admin_router.post("/upload", status_code=status.HTTP_201_CREATED)
async def admin_upload_file(
    resource_id: Optional[str] = Form(default=None),
    is_primary: bool = Form(default=True),
    crs: Optional[str] = Form(default=None),
    relative_path: Optional[str] = Form(default=None),
    allow_any_format: bool = Form(default=True),
    file: UploadFile = File(...),
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return await file_storage_service.upload_file(
        resource_id=resource_id,
        file=file,
        is_primary=is_primary,
        crs=crs,
        relative_path=relative_path,
        allow_any_format=allow_any_format,
        actor_uid=actor["uid"],
    )


@admin_router.post("/upload-chunk")
async def admin_upload_chunk(
    upload_id: str = Form(...),
    chunk_index: int = Form(...),
    total_chunks: int = Form(...),
    filename: str = Form(...),
    resource_id: Optional[str] = Form(default=None),
    is_primary: bool = Form(default=True),
    crs: Optional[str] = Form(default=None),
    relative_path: Optional[str] = Form(default=None),
    allow_any_format: bool = Form(default=True),
    chunk: UploadFile = File(...),
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return await file_storage_service.upload_chunk(
        upload_id=upload_id,
        chunk_index=chunk_index,
        total_chunks=total_chunks,
        filename=filename,
        chunk=chunk,
        resource_id=resource_id,
        is_primary=is_primary,
        crs=crs,
        relative_path=relative_path,
        allow_any_format=allow_any_format,
        actor_uid=actor["uid"],
    )


@admin_router.post("/{file_id}/replace")
async def admin_replace_file(
    file_id: str,
    crs: Optional[str] = Form(default=None),
    file: UploadFile = File(...),
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return await file_storage_service.replace_file(
        file_id=file_id,
        file=file,
        crs=crs,
        actor_uid=actor["uid"],
    )


@admin_router.delete("/{file_id}")
def admin_delete_file(
    file_id: str,
    actor: Dict[str, Any] = Depends(require_admin),
) -> Dict[str, Any]:
    return file_storage_service.delete_file(file_id=file_id, actor_uid=actor["uid"])


@admin_router.post("/{file_id}/link-resource", response_model=ResourceFileRecord)
def admin_link_file_to_resource(
    file_id: str,
    resource_id: str = Query(...),
    actor: Dict[str, Any] = Depends(require_admin),
) -> ResourceFileRecord:
    return file_storage_service.link_file_to_resource(file_id=file_id, resource_id=resource_id, actor_uid=actor["uid"])


@admin_router.get("", response_model=List[ResourceFileRecord])
def admin_list_files(
    resource_id: Optional[str] = None,
    fmt: Optional[str] = Query(default=None, alias="format"),
    status_filter: Optional[str] = Query(default=None, alias="status"),
) -> List[ResourceFileRecord]:
    return file_storage_service.list_files(resource_id=resource_id, fmt=fmt, status_filter=status_filter)


@admin_router.get("/storage/summary", response_model=StorageSummaryResponse)
def admin_storage_summary() -> StorageSummaryResponse:
    return file_storage_service.get_storage_summary()


@admin_router.get("/storage/settings", response_model=StorageSettingsConfig)
def admin_get_storage_settings() -> StorageSettingsConfig:
    return file_storage_service.get_settings()


@admin_router.put("/storage/settings", response_model=StorageSettingsConfig)
def admin_update_storage_settings(
    payload: StorageSettingsConfig,
    _super: Dict[str, Any] = Depends(require_super_admin),
) -> StorageSettingsConfig:
    return file_storage_service.update_settings(payload)


@admin_router.get("/history", response_model=List[FileUploadLogRecord])
def admin_upload_history() -> List[FileUploadLogRecord]:
    return file_storage_service.list_upload_logs()


@admin_router.get("/{file_id}", response_model=ResourceFileRecord)
def admin_get_file(file_id: str) -> ResourceFileRecord:
    return file_storage_service.get_file(file_id)


@admin_router.get("/{file_id}/download")
def admin_download_file(
    file_id: str,
    download: bool = Query(default=False),
) -> Response:
    """Stream an uploaded file for authorized administrator preview or download."""
    frec = file_storage_service.get_file(file_id)
    raw = file_storage_service.get_file_bytes(
        file_id,
        frec.storage_path if frec.storage_provider == "firebase_storage" else None,
    )
    if raw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Stored file bytes are unavailable.")
    disposition = "attachment" if download else "inline"
    return Response(
        content=raw,
        media_type=frec.mime_type or "application/octet-stream",
        headers={
            "Content-Disposition": f'{disposition}; filename="{frec.original_filename}"',
            "Cache-Control": "no-store",
        },
    )


@admin_router.put("/{file_id}", response_model=ResourceFileRecord)
def admin_update_file(file_id: str, payload: ResourceFileUpdate) -> ResourceFileRecord:
    return file_storage_service.update_file(file_id, payload)


@admin_router.post("/{file_id}/validate", response_model=FileValidationReport)
def admin_validate_file(file_id: str) -> FileValidationReport:
    return file_storage_service.validate_file(file_id)


@admin_router.get("/{file_id}/validation-report", response_model=Optional[FileValidationReport])
def admin_get_validation_report(file_id: str) -> Optional[FileValidationReport]:
    return file_storage_service.get_validation_report(file_id)


@admin_router.post("/{file_id}/verify", response_model=ResourceFileRecord)
def admin_verify_file(
    file_id: str,
    decision: str = Query(default="verified"),
    reason: Optional[str] = Query(default=None),
    actor: Dict[str, Any] = Depends(require_admin),
) -> ResourceFileRecord:
    return file_storage_service.verify_file(file_id, decision, reason, actor["uid"])


@admin_router.post("/{file_id}/archive", response_model=ResourceFileRecord)
def admin_archive_file(file_id: str) -> ResourceFileRecord:
    return file_storage_service.archive_file(file_id)


@admin_router.post("/{file_id}/restore", response_model=ResourceFileRecord)
def admin_restore_file(file_id: str) -> ResourceFileRecord:
    return file_storage_service.restore_file(file_id)


@admin_router.get("/{file_id}/versions")
def admin_list_file_versions(file_id: str) -> List[Dict[str, Any]]:
    return file_storage_service.list_file_versions(file_id)
