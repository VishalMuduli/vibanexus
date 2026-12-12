from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Query

from app.core.security import require_admin
from app.models.download_verification import (
    AdminRequestReviewPayload,
    AdminVerifyFilePayload,
    DownloadOverviewStats,
    DownloadRequestRecord,
    DownloadSettingsConfig,
    FileAvailabilityCheckRecord,
)
from app.models.file_storage import ResourceFileRecord
from app.services.download_verification_service import download_verification_service
from app.services.file_storage_service import file_storage_service

admin_router = APIRouter(
    prefix="/admin/download-verification",
    tags=["Admin Download Verification"],
    dependencies=[Depends(require_admin)],
)


@admin_router.get("/overview", response_model=DownloadOverviewStats)
async def get_overview():
    return download_verification_service.get_overview()


@admin_router.get("/requests")
async def list_requests(
    status: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
):
    items, total = download_verification_service.list_requests(
        status_filter=status, q=q, page=page, page_size=page_size
    )
    return {
        "items": [i.model_dump(mode="json") for i in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@admin_router.get("/requests/{download_id}")
async def get_request_detail(download_id: str):
    return download_verification_service.get_request_detail(download_id)


@admin_router.post("/requests/{download_id}/review", response_model=DownloadRequestRecord)
async def review_request(
    download_id: str,
    payload: AdminRequestReviewPayload,
    user: Dict[str, Any] = Depends(require_admin),
):
    return download_verification_service.review_request(download_id, payload, actor_uid=user["uid"])


@admin_router.get("/logs")
async def list_logs(
    outcome: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
):
    items, total = download_verification_service.list_logs(outcome=outcome, page=page, page_size=page_size)
    return {
        "items": [i.model_dump(mode="json") for i in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@admin_router.get("/files", response_model=List[ResourceFileRecord])
async def list_files_for_availability():
    return file_storage_service.list_files()


@admin_router.post("/files/{file_id}/verify", response_model=FileAvailabilityCheckRecord)
async def verify_file_availability(
    file_id: str,
    payload: Optional[AdminVerifyFilePayload] = None,
    user: Dict[str, Any] = Depends(require_admin),
):
    return download_verification_service.check_file_availability(
        file_id,
        actor_uid=user["uid"],
        notes=payload.notes if payload else None,
        mark_for_review=payload.mark_for_review if payload else False,
    )


@admin_router.post("/files/{file_id}/retry", response_model=FileAvailabilityCheckRecord)
async def retry_file_verification(
    file_id: str,
    user: Dict[str, Any] = Depends(require_admin),
):
    return download_verification_service.check_file_availability(
        file_id,
        actor_uid=user["uid"],
        notes="Manual verification retry triggered by administrator.",
    )


@admin_router.get("/settings", response_model=DownloadSettingsConfig)
async def get_settings():
    return download_verification_service.get_settings()


@admin_router.patch("/settings", response_model=DownloadSettingsConfig)
async def update_settings(
    payload: DownloadSettingsConfig,
    user: Dict[str, Any] = Depends(require_admin),
):
    return download_verification_service.update_settings(payload, actor_uid=user["uid"])
