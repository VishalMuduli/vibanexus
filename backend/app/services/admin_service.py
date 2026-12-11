from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
import httpx
from fastapi import UploadFile
from app.core.config import get_settings
from app.models.admin import (
    AdminAnalyticsSummary,
    DownloadVerificationResult,
    FileUploadResult,
)
from app.models.resource import ResourceStatus, VerificationStatus
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service
from app.services.source_service import source_service


class AdminService:
    async def verify_resource_download(self, resource_id: str) -> DownloadVerificationResult:
        """
        Perform a real HTTP HEAD (falling back to GET headers) check against the resource URL.
        Never claims a download is verified unless the HTTP response confirms 2xx/3xx availability.
        """
        resource = catalogue_service.get_resource(resource_id)
        target_url = str(resource.download_url or resource.original_url)
        now = datetime.now(timezone.utc).isoformat()

        reachable = False
        http_status = None
        content_type = None
        content_length = None
        message = "Verification failed."

        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=12.0) as client:
                resp = await client.head(target_url)
                if resp.status_code in (405, 403):
                    async with client.stream("GET", target_url) as stream_resp:
                        http_status = stream_resp.status_code
                        content_type = stream_resp.headers.get("content-type")
                        raw_len = stream_resp.headers.get("content-length")
                        content_length = int(raw_len) if raw_len and raw_len.isdigit() else None
                        reachable = 200 <= stream_resp.status_code < 400
                else:
                    http_status = resp.status_code
                    content_type = resp.headers.get("content-type")
                    raw_len = resp.headers.get("content-length")
                    content_length = int(raw_len) if raw_len and raw_len.isdigit() else None
                    reachable = 200 <= resp.status_code < 400

                message = (
                    f"Source confirmed HTTP {http_status}."
                    if reachable
                    else f"Source returned non-success HTTP {http_status}."
                )
        except Exception as exc:
            message = f"Source unreachable: {exc}"

        new_status = VerificationStatus.VERIFIED if reachable else VerificationStatus.UNREACHABLE
        existing = resource.model_dump(mode="json")
        existing["verification_status"] = new_status.value
        existing["last_verified_at"] = now
        existing["updated_at"] = now
        firebase_service.set_document("resources", resource_id, existing)

        return DownloadVerificationResult(
            resource_id=resource_id,
            checked_url=target_url,
            reachable=reachable,
            http_status=http_status,
            content_type=content_type,
            content_length=content_length,
            verified_at=now,
            message=message,
        )

    async def upload_file(self, file: UploadFile) -> FileUploadResult:
        settings = get_settings()
        safe_name = Path(file.filename or "upload.bin").name
        blocked_ext = {".exe", ".bat", ".cmd", ".sh", ".ps1", ".msi", ".dll", ".js", ".vbs", ".php"}
        if Path(safe_name).suffix.lower() in blocked_ext:
            raise ValueError("Executable or script file uploads are strictly prohibited.")

        content = await file.read()
        size_bytes = len(content)
        max_bytes = settings.GIS_MAX_UPLOAD_MB * 1024 * 1024
        if size_bytes > max_bytes:
            raise ValueError(f"File exceeds maximum allowed size of {settings.GIS_MAX_UPLOAD_MB} MB.")

        storage_path = f"staging_uploads/{uuid4().hex[:8]}_{safe_name}"
        content_type = file.content_type or "application/octet-stream"

        public_url = firebase_service.upload_bytes(storage_path, content, content_type)
        if not public_url:
            local_dir = Path(settings.GIS_TEMP_DIR) / "uploads"
            local_dir.mkdir(parents=True, exist_ok=True)
            local_path = local_dir / safe_name
            local_path.write_bytes(content)
            public_url = f"local://{local_path.as_posix()}"

        return FileUploadResult(
            filename=safe_name,
            storage_path=storage_path,
            public_url=public_url,
            content_type=content_type,
            size_bytes=size_bytes,
        )

    def get_analytics_summary(self) -> AdminAnalyticsSummary:
        sources = source_service.list_sources()
        resources, _ = catalogue_service.list_resources(public_only=False, page=1, page_size=500)
        cat_counts = Counter(r.category.value for r in resources)
        fmt_counts = Counter(r.file_format.value for r in resources)
        state_counts = Counter(r.state or r.state_or_region or "Unspecified" for r in resources)
        source_counts = Counter(r.source_agency for r in resources)

        return AdminAnalyticsSummary(
            total_sources=len(sources),
            active_sources=sum(1 for s in sources if s.is_active),
            total_resources=len(resources),
            verified_resources=sum(1 for r in resources if r.verification_status == VerificationStatus.VERIFIED),
            published_resources=sum(1 for r in resources if r.resource_status == ResourceStatus.PUBLISHED),
            pending_resources=sum(1 for r in resources if r.verification_status == VerificationStatus.PENDING),
            expired_resources=sum(1 for r in resources if r.verification_status == VerificationStatus.EXPIRED),
            unreachable_resources=sum(1 for r in resources if r.verification_status == VerificationStatus.UNREACHABLE),
            resources_by_category=dict(cat_counts),
            resources_by_format=dict(fmt_counts),
            resources_by_state=dict(state_counts),
            resources_by_source=dict(source_counts),
        )


admin_service = AdminService()
