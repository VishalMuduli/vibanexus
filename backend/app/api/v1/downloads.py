from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse

from app.core.security import get_current_user, get_optional_current_user, is_admin_user, require_admin
from app.models.download_verification import (
    DownloadAuthorizeResponse,
    DownloadRequestCreate,
    DownloadRequestRecord,
    DownloadRequestStatus,
    FileAvailabilityCheckRecord,
    PublicDownloadableFileItem,
)
from app.models.user import DownloadRecord, DownloadRecordCreate
from app.services.catalogue_service import catalogue_service
from app.services.download_service import download_service
from app.services.download_verification_service import download_verification_service
from app.services.file_storage_service import file_storage_service
from app.services.subscription_service import subscription_service

router = APIRouter(prefix="/downloads", tags=["Downloads"])


@router.get("/resource/{resource_id}/files", response_model=List[PublicDownloadableFileItem])
async def list_resource_download_files(
    resource_id: str,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """List verified availability and download eligibility for a published resource's files."""
    return download_verification_service.list_resource_files_for_public(
        resource_id,
        is_admin=is_admin_user(user),
    )


@router.post("/request", response_model=DownloadAuthorizeResponse)
async def request_download(
    payload: DownloadRequestCreate,
    request: Request,
    user: Optional[Dict[str, Any]] = Depends(get_optional_current_user),
):
    """Validate resource, storage availability, and access permissions before issuing download."""
    client_ip = request.client.host if request.client else "anonymous"
    base_url = str(request.base_url).rstrip("/")
    return download_verification_service.request_download(
        payload,
        auth_user=user,
        client_key=client_ip,
        api_base_url=base_url,
    )


@router.get("/{download_id}/status", response_model=DownloadRequestRecord)
async def get_download_status(download_id: str):
    """Retrieve tracked download request status (never exposes storage_reference publicly)."""
    rec = download_verification_service.get_request_status(download_id)
    rec.storage_reference = None
    return rec


@router.get("/stream/{download_id}")
async def stream_authorized_download(
    download_id: str,
    file_id: str = Query(...),
    exp: int = Query(...),
    token: str = Query(...),
    range_header: Optional[str] = Header(default=None, alias="Range"),
):
    """Stream an authorized file with HMAC token verification, expiration check, and HTTP Range support."""
    if not download_verification_service.verify_stream_token(download_id, file_id, exp, token):
        try:
            from app.services.security_perf_service import security_perf_service
            security_perf_service.record_security_event(
                event_type="suspicious_download_request",
                severity="high",
                resource_id=download_id,
                file_id=file_id,
                outcome="blocked",
                error_code="INVALID_STREAM_TOKEN",
            )
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Download authorization link is invalid or has expired.",
        )

    req_rec = download_verification_service.get_request_status(download_id)
    if req_rec.status == DownloadRequestStatus.COMPLETED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This download link has already been used. Request a new download authorization.",
        )
    if req_rec.file_id != file_id or req_rec.status not in (
        DownloadRequestStatus.AUTHORIZED,
        DownloadRequestStatus.IN_PROGRESS,
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Download authorization is not valid.")

    frec = file_storage_service.get_file(file_id)
    raw = file_storage_service.get_file_bytes(
        file_id, frec.storage_path if frec.storage_provider == "firebase_storage" else None
    )
    if raw is None:
        download_verification_service.mark_stream_failed(download_id, "Storage object is unavailable.")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Storage object is unavailable.")

    total_len = len(raw)
    headers = {
        "Content-Disposition": f'attachment; filename="{frec.stored_filename}"',
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
    }

    if range_header and range_header.startswith("bytes="):
        spec = range_header.replace("bytes=", "", 1).split(",")[0].strip()
        start_str, _, end_str = spec.partition("-")
        start = int(start_str) if start_str else 0
        end = int(end_str) if end_str else total_len - 1
        end = min(end, total_len - 1)
        if start > end or start >= total_len:
            raise HTTPException(status_code=status.HTTP_416_RANGE_NOT_SATISFIABLE)
        chunk = raw[start : end + 1]
        headers["Content-Range"] = f"bytes {start}-{end}/{total_len}"
        headers["Content-Length"] = str(len(chunk))
        if end == total_len - 1:
            download_verification_service.mark_stream_completed(download_id, total_len)
        return Response(content=chunk, status_code=status.HTTP_206_PARTIAL_CONTENT, media_type=frec.mime_type, headers=headers)

    async def _iter_chunks():
        chunk_size = 65536
        for idx in range(0, total_len, chunk_size):
            yield raw[idx : idx + chunk_size]
        download_verification_service.mark_stream_completed(download_id, total_len)

    headers["Content-Length"] = str(total_len)
    return StreamingResponse(_iter_chunks(), media_type=frec.mime_type, headers=headers)


@router.post("/{download_id}/cancel")
async def cancel_download(
    download_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Cancel an in-flight/authorized download and release its reserved quota slot."""
    req_rec = download_verification_service.get_request_status(download_id)
    if req_rec.user_id and req_rec.user_id != user["uid"] and user.get("role") not in ("admin", "super_admin"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to cancel this download.")
    download_verification_service.mark_stream_failed(download_id, "Cancelled by user")
    return {"download_id": download_id, "status": "failed", "quota_released": True}


@router.get("/files/{file_id}/availability", response_model=FileAvailabilityCheckRecord)
async def get_file_availability(file_id: str):
    """Return latest verified storage availability for a file."""
    latest = download_verification_service.get_latest_file_check(file_id)
    if latest:
        return latest
    return download_verification_service.check_file_availability(file_id, actor_uid="system")


@router.post("/verify-file", response_model=FileAvailabilityCheckRecord)
async def verify_file_endpoint(
    file_id: str = Query(...),
    user: Dict[str, Any] = Depends(require_admin),
):
    """Administrator endpoint to run live storage & SHA-256 verification on a file."""
    return download_verification_service.check_file_availability(file_id, actor_uid=user["uid"])


@router.post("/authorize/{resource_id}")
async def authorize_download(
    resource_id: str,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Enforce KYC verification, active subscription, and IST daily download limit (bypassed for admins)."""
    admin_bypass = is_admin_user(user)
    res = catalogue_service.get_resource(resource_id, public_only=not admin_bypass)
    if admin_bypass:
        quota = {
            "allowed": True,
            "plan_code": "admin_unlimited",
            "daily_limit": 999999,
            "downloads_used_today": 0,
            "remaining_today": 999999,
            "is_admin": True,
        }
    else:
        quota = subscription_service.check_and_consume_download_quota(user["uid"], resource_id)
    return {
        "resource_id": resource_id,
        "title": res.title,
        "download_url": str(res.download_url) if res.download_url else str(res.original_url),
        "quota": quota,
    }


@router.post("/record", response_model=DownloadRecord, status_code=status.HTTP_201_CREATED)
async def record_download(
    payload: DownloadRecordCreate,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Record a genuine download event for the authenticated user."""
    return download_service.record_download(payload=payload, uid=user["uid"])


@router.get("/history", response_model=List[DownloadRecord])
async def get_download_history(user: Dict[str, Any] = Depends(get_current_user)):
    """Retrieve download history owned by the authenticated user."""
    return download_service.list_user_history(uid=user["uid"])
