from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import ipaddress
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse
from uuid import uuid4

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.exceptions import BadRequestError, ForbiddenError, NotFoundError
from app.models.download_verification import (
    AdminRequestReviewPayload,
    AdminVerifyFilePayload,
    AvailabilityCheckStatus,
    ChecksumVerificationStatus,
    DownloadAuthorizeResponse,
    DownloadLogRecord,
    DownloadMethod,
    DownloadOverviewStats,
    DownloadRequestCreate,
    DownloadRequestRecord,
    DownloadRequestStatus,
    DownloadSettingsConfig,
    FileAvailabilityCheckRecord,
    PublicDownloadableFileItem,
)
from app.models.file_storage import (
    FileAvailabilityStatus,
    FileValidationStatus,
    FileVerificationStatus,
    ResourceFileRecord,
)
from app.models.resource import (
    CatalogueResourceUpdate,
    ResourceStatus,
    VerificationStatus,
)
from app.services.catalogue_service import catalogue_service
from app.services.file_storage_service import file_storage_service
from app.services.firebase_service import firebase_service
from app.services.source_service import source_service
from app.services.subscription_service import subscription_service

REQUESTS_COL = "download_requests"
LOGS_COL = "download_logs"
CHECKS_COL = "file_availability_checks"
SETTINGS_COL = "download_settings"
AUDIT_COL = "audit_logs"
GLOBAL_DOC = "global"

_RATE_WINDOWS: Dict[str, List[float]] = defaultdict(list)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_safe_external_url(raw_url: str) -> Tuple[bool, Optional[str]]:
    """Reject non-HTTP(S) schemes and private/loopback/link-local hosts (SSRF & open-redirect guard)."""
    try:
        parsed = urlparse(raw_url)
    except Exception:
        return False, "Malformed external URL."
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False, "External URL must use HTTP or HTTPS with a valid host."
    host = (parsed.hostname or "").strip().lower()
    if not host or host in ("localhost", "127.0.0.1", "0.0.0.0", "::1"):
        return False, "Private or loopback hostnames are not permitted."
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False, "Private IP addresses are not permitted."
    except ValueError:
        pass
    return True, None


class DownloadVerificationService:
    def _signing_secret(self) -> bytes:
        settings = get_settings()
        secret = settings.API_SECRET_KEY or f"viba-nexus-{settings.FIREBASE_PROJECT_ID}-dl"
        return secret.encode("utf-8")

    def _sign_stream_token(self, download_id: str, file_id: str, exp_ts: int) -> str:
        msg = f"{download_id}:{file_id}:{exp_ts}".encode("utf-8")
        return hmac.new(self._signing_secret(), msg, hashlib.sha256).hexdigest()

    def verify_stream_token(self, download_id: str, file_id: str, exp_ts: int, token: str) -> bool:
        if int(time.time()) > exp_ts:
            return False
        expected = self._sign_stream_token(download_id, file_id, exp_ts)
        return hmac.compare_digest(expected, token)

    def _audit(self, actor_uid: str, action: str, target_id: str, details: Dict[str, Any]) -> None:
        aid = f"aud_{uuid4().hex[:12]}"
        firebase_service.set_document(
            AUDIT_COL,
            aid,
            {
                "audit_id": aid,
                "actor_uid": actor_uid,
                "action": action,
                "target_id": target_id,
                "details": details,
                "timestamp": _now_iso(),
            },
        )

    def _log_event(
        self,
        *,
        download_id: str,
        resource_id: str,
        file_id: Optional[str],
        event_type: str,
        outcome: str,
        verification_result: str,
        access_category: str,
        user_id: Optional[str] = None,
        anonymous_session_id: Optional[str] = None,
        file_size: Optional[int] = None,
        error_code: Optional[str] = None,
        failure_reason: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> DownloadLogRecord:
        log_id = f"dlog_{uuid4().hex[:12]}"
        rec = DownloadLogRecord(
            log_id=log_id,
            download_id=download_id,
            resource_id=resource_id,
            file_id=file_id,
            event_type=event_type,
            event_timestamp=_now_iso(),
            outcome=outcome,
            verification_result=verification_result,
            access_category=access_category,
            user_id=user_id,
            anonymous_session_id=anonymous_session_id,
            file_size=file_size,
            error_code=error_code,
            failure_reason=failure_reason,
            metadata=metadata or {},
        )
        firebase_service.set_document(LOGS_COL, log_id, rec.model_dump(mode="json"))
        return rec

    def _enforce_rate_limit(self, key: str, limit_per_minute: int) -> None:
        now = time.monotonic()
        bucket = [t for t in _RATE_WINDOWS[key] if now - t < 60.0]
        if len(bucket) >= limit_per_minute:
            _RATE_WINDOWS[key] = bucket
            raise ForbiddenError("Download rate limit exceeded. Please wait before retrying.")
        bucket.append(now)
        _RATE_WINDOWS[key] = bucket

    # ------------------------------------------------------------------
    # Settings
    # ------------------------------------------------------------------
    def get_settings(self) -> DownloadSettingsConfig:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_DOC)
        return DownloadSettingsConfig(**doc) if doc else DownloadSettingsConfig()

    def update_settings(self, payload: DownloadSettingsConfig, actor_uid: str) -> DownloadSettingsConfig:
        payload.updated_at = _now_iso()
        payload.updated_by = actor_uid
        firebase_service.set_document(SETTINGS_COL, GLOBAL_DOC, payload.model_dump(mode="json"))
        self._audit(actor_uid, "download_settings_updated", GLOBAL_DOC, payload.model_dump(mode="json"))
        return payload

    # ------------------------------------------------------------------
    # File Availability & SHA-256 Integrity Verification
    # ------------------------------------------------------------------
    def check_file_availability(
        self,
        file_id: str,
        *,
        actor_uid: str = "system",
        notes: Optional[str] = None,
        mark_for_review: bool = False,
    ) -> FileAvailabilityCheckRecord:
        frec = file_storage_service.get_file(file_id)
        now = _now_iso()

        # Check genuine storage existence (never trust Firestore metadata alone)
        storage_exists = False
        actual_size: Optional[int] = None
        actual_mime: Optional[str] = frec.mime_type
        calculated_checksum: Optional[str] = None
        checksum_status = ChecksumVerificationStatus.UNVERIFIABLE

        remote_info = firebase_service.storage_object_info(frec.storage_path)
        raw_bytes = file_storage_service.get_file_bytes(
            file_id, frec.storage_path if frec.storage_provider == "firebase_storage" else None
        )

        if remote_info is not None:
            storage_exists = bool(remote_info.get("exists"))
            if storage_exists:
                actual_size = remote_info.get("size") or frec.file_size_bytes
                actual_mime = remote_info.get("content_type") or frec.mime_type
        elif frec.storage_provider == "local_staging":
            storage_exists = raw_bytes is not None
            if raw_bytes is not None:
                actual_size = len(raw_bytes)
        else:
            storage_exists = raw_bytes is not None
            if raw_bytes is not None:
                actual_size = len(raw_bytes)

        if raw_bytes is not None:
            calculated_checksum = hashlib.sha256(raw_bytes).hexdigest()
            if not frec.checksum_sha256:
                checksum_status = ChecksumVerificationStatus.MISSING_CHECKSUM
            elif calculated_checksum == frec.checksum_sha256:
                checksum_status = ChecksumVerificationStatus.VERIFIED
            else:
                checksum_status = ChecksumVerificationStatus.MISMATCH
        elif not frec.checksum_sha256:
            checksum_status = ChecksumVerificationStatus.MISSING_CHECKSUM

        # Determine honest availability status
        if frec.availability_status == FileAvailabilityStatus.ARCHIVED:
            avail_status = AvailabilityCheckStatus.ARCHIVED
        elif frec.malware_scan_status == "quarantined":
            avail_status = AvailabilityCheckStatus.QUARANTINED
        elif not storage_exists:
            avail_status = AvailabilityCheckStatus.MISSING
        elif frec.validation_status == FileValidationStatus.INVALID:
            avail_status = AvailabilityCheckStatus.VERIFICATION_FAILED
        elif checksum_status == ChecksumVerificationStatus.MISMATCH:
            avail_status = AvailabilityCheckStatus.VERIFICATION_FAILED
        elif mark_for_review or frec.verification_status != FileVerificationStatus.VERIFIED:
            avail_status = AvailabilityCheckStatus.PENDING_VERIFICATION
        else:
            avail_status = AvailabilityCheckStatus.AVAILABLE

        # Sync honest availability onto resource_files doc without auto-publishing resource
        file_doc = frec.model_dump(mode="json")
        if avail_status == AvailabilityCheckStatus.MISSING:
            file_doc["availability_status"] = FileAvailabilityStatus.MISSING.value
        elif avail_status == AvailabilityCheckStatus.AVAILABLE:
            file_doc["availability_status"] = FileAvailabilityStatus.AVAILABLE.value
        file_doc["updated_at"] = now
        firebase_service.set_document("resource_files", file_id, file_doc)

        versions = file_storage_service.list_file_versions(file_id)
        latest_ver = versions[0]["version_number"] if versions else "v1.0"

        check_id = f"chk_{uuid4().hex[:12]}"
        check_rec = FileAvailabilityCheckRecord(
            check_id=check_id,
            file_id=file_id,
            resource_id=frec.resource_id,
            storage_provider=frec.storage_provider,
            storage_object_exists=storage_exists,
            availability_status=avail_status,
            file_size=actual_size,
            mime_type=actual_mime,
            file_format=frec.detected_format,
            file_version=latest_ver,
            checksum=calculated_checksum,
            checksum_algorithm="SHA-256",
            checksum_status=checksum_status,
            checked_at=now,
            checked_by=actor_uid,
            verification_notes=notes,
        )
        firebase_service.set_document(CHECKS_COL, check_id, check_rec.model_dump(mode="json"))
        if actor_uid != "system":
            self._audit(
                actor_uid,
                "file_availability_checked",
                file_id,
                {"availability_status": avail_status.value, "checksum_status": checksum_status.value},
            )
        return check_rec

    def get_latest_file_check(self, file_id: str) -> Optional[FileAvailabilityCheckRecord]:
        docs = [d for d in firebase_service.list_documents(CHECKS_COL) if d.get("file_id") == file_id]
        if not docs:
            return None
        docs.sort(key=lambda d: d.get("checked_at", ""), reverse=True)
        return FileAvailabilityCheckRecord(**docs[0])

    # ------------------------------------------------------------------
    # Public Resource Downloadable Files Listing
    # ------------------------------------------------------------------
    def list_resource_files_for_public(self, resource_id: str) -> List[PublicDownloadableFileItem]:
        res = catalogue_service.get_resource(resource_id, public_only=True)
        settings = self.get_settings()
        attached = file_storage_service.list_files(resource_id=resource_id)

        source_verified = True
        try:
            src = source_service.get_source(res.source_id)
            source_verified = src.is_active
        except Exception:
            source_verified = False

        items: List[PublicDownloadableFileItem] = []
        for frec in attached:
            if frec.availability_status == FileAvailabilityStatus.ARCHIVED:
                continue
            check = self.check_file_availability(frec.file_id, actor_uid="system")
            versions = file_storage_service.list_file_versions(frec.file_id)
            ver = versions[0]["version_number"] if versions else "v1.0"

            downloadable = (
                settings.downloads_enabled
                and source_verified
                and res.verification_status == VerificationStatus.VERIFIED
                and check.availability_status == AvailabilityCheckStatus.AVAILABLE
                and frec.verification_status == FileVerificationStatus.VERIFIED
                and frec.validation_status == FileValidationStatus.VALID
            )
            reason = None
            if not settings.downloads_enabled:
                reason = "Downloads are temporarily disabled by administrator settings."
            elif not source_verified:
                reason = "Associated government source is inactive or unverified."
            elif check.availability_status != AvailabilityCheckStatus.AVAILABLE:
                reason = f"File status: {check.availability_status.value.replace('_', ' ')}."

            items.append(
                PublicDownloadableFileItem(
                    file_id=frec.file_id,
                    resource_id=resource_id,
                    file_name=frec.original_filename,
                    file_format=frec.detected_format,
                    file_size_bytes=check.file_size or frec.file_size_bytes,
                    file_version=ver,
                    source_name=res.source_agency,
                    access_category=(res.access_restrictions or res.download_origin.value or "public"),
                    availability_status=check.availability_status,
                    verification_status=frec.verification_status.value,
                    licence=res.licence,
                    last_verified_at=check.checked_at,
                    downloadable=downloadable,
                    unavailable_reason=reason,
                    is_external_link=False,
                )
            )

        # If no attached storage files, check approved external official download link
        if not items and (res.download_url or res.original_url) and res.download_available:
            target = str(res.download_url or res.original_url)
            safe, safe_err = _is_safe_external_url(target)
            is_verified = res.verification_status == VerificationStatus.VERIFIED
            downloadable = settings.downloads_enabled and source_verified and is_verified and safe
            items.append(
                PublicDownloadableFileItem(
                    file_id=None,
                    resource_id=resource_id,
                    file_name=f"{res.title} ({res.file_format.value})",
                    file_format=res.file_format.value,
                    file_size_bytes=None,
                    file_version="external",
                    source_name=res.source_agency,
                    access_category=(res.access_restrictions or res.download_origin.value or "public"),
                    availability_status=(
                        AvailabilityCheckStatus.AVAILABLE
                        if downloadable
                        else AvailabilityCheckStatus.PENDING_VERIFICATION
                    ),
                    verification_status=res.verification_status.value,
                    licence=res.licence,
                    last_verified_at=res.last_verified_at,
                    downloadable=downloadable,
                    unavailable_reason=safe_err if not safe else (None if downloadable else "Pending verification."),
                    is_external_link=True,
                )
            )
        return items

    # ------------------------------------------------------------------
    # Secure Download Request & Authorization
    # ------------------------------------------------------------------
    def _record_denied_or_failed(
        self,
        *,
        download_id: str,
        resource_id: str,
        resource_title: str,
        file_id: Optional[str],
        file_name: Optional[str],
        file_format: Optional[str],
        access_type: str,
        user_id: Optional[str],
        anonymous_session_id: Optional[str],
        status_val: DownloadRequestStatus,
        reason: str,
        error_code: str,
    ) -> None:
        now = _now_iso()
        req = DownloadRequestRecord(
            download_id=download_id,
            resource_id=resource_id,
            resource_title=resource_title,
            file_id=file_id,
            file_name=file_name,
            file_format=file_format,
            user_id=user_id,
            anonymous_session_id=anonymous_session_id,
            access_type=access_type,
            status=status_val,
            verification_status="failed",
            requested_at=now,
            failure_reason=reason,
            created_at=now,
            updated_at=now,
        )
        firebase_service.set_document(REQUESTS_COL, download_id, req.model_dump(mode="json"))
        self._log_event(
            download_id=download_id,
            resource_id=resource_id,
            file_id=file_id,
            event_type=status_val.value,
            outcome=status_val.value,
            verification_result="failed",
            access_category=access_type,
            user_id=user_id,
            anonymous_session_id=anonymous_session_id,
            error_code=error_code,
            failure_reason=reason,
        )

    def request_download(
        self,
        payload: DownloadRequestCreate,
        *,
        auth_user: Optional[Dict[str, Any]],
        client_key: str,
        api_base_url: str,
    ) -> DownloadAuthorizeResponse:
        settings = self.get_settings()
        download_id = f"dlr_{uuid4().hex[:12]}"
        user_id = auth_user.get("uid") if auth_user else None
        anon_id = None if user_id else (payload.anonymous_session_id or f"anon_{uuid4().hex[:8]}")

        if not settings.downloads_enabled:
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=payload.resource_id,
                resource_title="",
                file_id=payload.file_id,
                file_name=None,
                file_format=None,
                access_type="unknown",
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason="Platform downloads are currently disabled by administrator.",
                error_code="DOWNLOADS_DISABLED",
            )
            raise ForbiddenError("Platform downloads are currently disabled.")

        self._enforce_rate_limit(user_id or client_key, settings.rate_limit_per_minute)

        # 1. Resource eligibility verification
        try:
            res = catalogue_service.get_resource(payload.resource_id, public_only=False)
        except NotFoundError:
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=payload.resource_id,
                resource_title="",
                file_id=payload.file_id,
                file_name=None,
                file_format=None,
                access_type="unknown",
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason="Resource does not exist.",
                error_code="RESOURCE_NOT_FOUND",
            )
            raise

        is_admin = bool(
            auth_user and (auth_user.get("admin") or auth_user.get("role") in ("admin", "super_admin"))
        )
        raw_restriction = (res.access_restrictions or "").strip().lower()
        if raw_restriction in ("restricted", "admin_only"):
            access_type = "restricted"
        elif raw_restriction == "login_required":
            access_type = "login_required"
        elif res.download_origin.value == "metadata_only":
            access_type = "metadata_only"
        else:
            access_type = "public"

        if res.resource_status != ResourceStatus.PUBLISHED or res.verification_status != VerificationStatus.VERIFIED:
            if not is_admin:
                reason = "Resource is not published and verified for download."
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=payload.file_id,
                    file_name=None,
                    file_format=res.file_format.value,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.DENIED,
                    reason=reason,
                    error_code="RESOURCE_NOT_ELIGIBLE",
                )
                raise ForbiddenError(reason)

        # 2. Government source verification
        try:
            src = source_service.get_source(res.source_id)
            if not src.is_active:
                raise ForbiddenError("Associated government source is inactive.")
        except NotFoundError:
            reason = "Associated government source record was not found."
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=payload.file_id,
                file_name=None,
                file_format=res.file_format.value,
                access_type=access_type,
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason=reason,
                error_code="SOURCE_NOT_VERIFIED",
            )
            raise ForbiddenError(reason)

        # 3. Access & permission checks
        if access_type == "restricted" and not is_admin:
            reason = "Restricted resource requires authorized administrator permissions."
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=payload.file_id,
                file_name=None,
                file_format=res.file_format.value,
                access_type=access_type,
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason=reason,
                error_code="RESTRICTED_ACCESS",
            )
            raise ForbiddenError(reason)

        if not auth_user:
            reason = "Authentication, Admin-approved KYC, and an active subscription are required to download resources."
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=payload.file_id,
                file_name=None,
                file_format=res.file_format.value,
                access_type=access_type,
                user_id=None,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason=reason,
                error_code="LOGIN_REQUIRED",
            )
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=reason)

        if access_type == "metadata_only":
            reason = "This resource is listed as metadata-only and has no downloadable file."
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=payload.file_id,
                file_name=None,
                file_format=res.file_format.value,
                access_type=access_type,
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.DENIED,
                reason=reason,
                error_code="METADATA_ONLY",
            )
            raise BadRequestError(reason)

        # 4. File-backed download vs verified external official link
        attached_files = file_storage_service.list_files(resource_id=res.id)
        target_file: Optional[ResourceFileRecord] = None
        if payload.file_id:
            target_file = file_storage_service.get_file(payload.file_id)
            if target_file.resource_id != res.id:
                reason = "File does not belong to the requested resource."
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=payload.file_id,
                    file_name=target_file.original_filename,
                    file_format=target_file.detected_format,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.DENIED,
                    reason=reason,
                    error_code="IDOR_MISMATCH",
                )
                raise ForbiddenError(reason)
        elif attached_files:
            target_file = next((f for f in attached_files if f.is_primary), attached_files[0])

        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()

        if target_file is not None:
            check = self.check_file_availability(target_file.file_id, actor_uid="system")
            if check.availability_status != AvailabilityCheckStatus.AVAILABLE:
                reason = f"File is not available for download ({check.availability_status.value})."
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=target_file.file_id,
                    file_name=target_file.original_filename,
                    file_format=target_file.detected_format,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.FAILED,
                    reason=reason,
                    error_code="FILE_UNAVAILABLE",
                )
                raise BadRequestError(reason)

            if settings.verify_checksum_before_download and check.checksum_status != ChecksumVerificationStatus.VERIFIED:
                reason = f"Checksum verification failed ({check.checksum_status.value})."
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=target_file.file_id,
                    file_name=target_file.original_filename,
                    file_format=target_file.detected_format,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.FAILED,
                    reason=reason,
                    error_code="CHECKSUM_FAILED",
                )
                raise BadRequestError(reason)

            max_bytes = settings.maximum_file_size_mb * 1024 * 1024
            if target_file.file_size_bytes > max_bytes:
                reason = f"File exceeds configured maximum download size ({settings.maximum_file_size_mb} MB)."
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=target_file.file_id,
                    file_name=target_file.original_filename,
                    file_format=target_file.detected_format,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.DENIED,
                    reason=reason,
                    error_code="SIZE_LIMIT_EXCEEDED",
                )
                raise ForbiddenError(reason)

            # Enforce KYC verification, active subscription & atomic quota reservation
            if not is_admin:
                try:
                    subscription_service.reserve_download_quota(user_id, res.id, download_id)
                except HTTPException as exc:
                    self._record_denied_or_failed(
                        download_id=download_id,
                        resource_id=res.id,
                        resource_title=res.title,
                        file_id=target_file.file_id,
                        file_name=target_file.original_filename,
                        file_format=target_file.detected_format,
                        access_type=access_type,
                        user_id=user_id,
                        anonymous_session_id=anon_id,
                        status_val=DownloadRequestStatus.DENIED,
                        reason=str(exc.detail),
                        error_code="SUBSCRIPTION_OR_QUOTA_DENIED",
                    )
                    raise

            exp_sec = settings.signed_url_expiration_seconds
            exp_dt = now_dt + timedelta(seconds=exp_sec)
            exp_ts = int(exp_dt.timestamp())

            # Always route through BACKEND_STREAM so original storage URLs are never exposed
            method = DownloadMethod.BACKEND_STREAM
            sig = self._sign_stream_token(download_id, target_file.file_id, exp_ts)
            dl_url = (
                f"{api_base_url.rstrip('/')}/api/v1/downloads/stream/{download_id}"
                f"?file_id={target_file.file_id}&exp={exp_ts}&token={sig}"
            )

            req = DownloadRequestRecord(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=target_file.file_id,
                file_name=target_file.original_filename,
                file_version_id=check.file_version or "v1.0",
                file_format=target_file.detected_format,
                file_size_bytes=check.file_size or target_file.file_size_bytes,
                user_id=user_id,
                anonymous_session_id=anon_id,
                access_type=access_type,
                status=DownloadRequestStatus.AUTHORIZED,
                verification_status="verified",
                download_method=method,
                requested_at=now_iso,
                authorized_at=now_iso,
                expires_at=exp_dt.isoformat(),
                storage_reference=target_file.storage_path,
                created_at=now_iso,
                updated_at=now_iso,
            )
            firebase_service.set_document(REQUESTS_COL, download_id, req.model_dump(mode="json"))
            self._log_event(
                download_id=download_id,
                resource_id=res.id,
                file_id=target_file.file_id,
                event_type="authorized",
                outcome="authorized",
                verification_result="verified",
                access_category=access_type,
                user_id=user_id,
                anonymous_session_id=anon_id,
                file_size=req.file_size_bytes,
                metadata={"method": method.value},
            )
            return DownloadAuthorizeResponse(
                download_id=download_id,
                resource_id=res.id,
                file_id=target_file.file_id,
                file_name=target_file.original_filename,
                file_format=target_file.detected_format,
                file_size_bytes=req.file_size_bytes,
                status=DownloadRequestStatus.AUTHORIZED,
                download_method=method,
                download_url=dl_url,
                expires_at=exp_dt.isoformat(),
                message="Download authorized with verified storage availability.",
            )

        # Fallback to verified official external URL (no attached file record)
        ext_url = str(res.download_url or res.original_url or "")
        safe, safe_err = _is_safe_external_url(ext_url)
        if not ext_url or not res.download_available or not safe:
            reason = safe_err or "No verified downloadable file or external link is available."
            self._record_denied_or_failed(
                download_id=download_id,
                resource_id=res.id,
                resource_title=res.title,
                file_id=None,
                file_name=None,
                file_format=res.file_format.value,
                access_type=access_type,
                user_id=user_id,
                anonymous_session_id=anon_id,
                status_val=DownloadRequestStatus.FAILED,
                reason=reason,
                error_code="NO_DOWNLOADABLE_SOURCE",
            )
            raise BadRequestError(reason)

        if not is_admin:
            try:
                subscription_service.check_and_consume_download_quota(user_id, res.id)
            except HTTPException as exc:
                self._record_denied_or_failed(
                    download_id=download_id,
                    resource_id=res.id,
                    resource_title=res.title,
                    file_id=None,
                    file_name=res.title,
                    file_format=res.file_format.value,
                    access_type=access_type,
                    user_id=user_id,
                    anonymous_session_id=anon_id,
                    status_val=DownloadRequestStatus.DENIED,
                    reason=str(exc.detail),
                    error_code="SUBSCRIPTION_OR_QUOTA_DENIED",
                )
                raise

        req = DownloadRequestRecord(
            download_id=download_id,
            resource_id=res.id,
            resource_title=res.title,
            file_id=None,
            file_name=res.title,
            file_version_id="external",
            file_format=res.file_format.value,
            file_size_bytes=None,
            user_id=user_id,
            anonymous_session_id=anon_id,
            access_type=access_type,
            status=DownloadRequestStatus.AUTHORIZED,
            verification_status=res.verification_status.value,
            download_method=DownloadMethod.EXTERNAL_VERIFIED_LINK,
            requested_at=now_iso,
            authorized_at=now_iso,
            created_at=now_iso,
            updated_at=now_iso,
        )
        firebase_service.set_document(REQUESTS_COL, download_id, req.model_dump(mode="json"))
        self._log_event(
            download_id=download_id,
            resource_id=res.id,
            file_id=None,
            event_type="authorized",
            outcome="authorized",
            verification_result=res.verification_status.value,
            access_category=access_type,
            user_id=user_id,
            anonymous_session_id=anon_id,
            file_size=None,
            metadata={"method": DownloadMethod.EXTERNAL_VERIFIED_LINK.value},
        )
        return DownloadAuthorizeResponse(
            download_id=download_id,
            resource_id=res.id,
            file_id=None,
            file_name=res.title,
            file_format=res.file_format.value,
            file_size_bytes=None,
            status=DownloadRequestStatus.AUTHORIZED,
            download_method=DownloadMethod.EXTERNAL_VERIFIED_LINK,
            download_url=ext_url,
            expires_at=None,
            message="Official external government download link verified.",
        )

    def mark_stream_completed(self, download_id: str, bytes_sent: int) -> None:
        doc = firebase_service.get_document(REQUESTS_COL, download_id)
        if not doc:
            return
        already_completed = doc.get("status") == DownloadRequestStatus.COMPLETED.value
        now = _now_iso()
        doc["status"] = DownloadRequestStatus.COMPLETED.value
        doc["completed_at"] = now
        doc["updated_at"] = now
        firebase_service.set_document(REQUESTS_COL, download_id, doc)
        if not already_completed and doc.get("user_id"):
            subscription_service.commit_download_quota(doc["user_id"], download_id, doc["resource_id"])
        self._log_event(
            download_id=download_id,
            resource_id=doc["resource_id"],
            file_id=doc.get("file_id"),
            event_type="completed",
            outcome="completed",
            verification_result="verified",
            access_category=doc.get("access_type", "public"),
            user_id=doc.get("user_id"),
            anonymous_session_id=doc.get("anonymous_session_id"),
            file_size=bytes_sent,
        )

    def mark_stream_failed(self, download_id: str, reason: str = "Download failed or cancelled") -> None:
        doc = firebase_service.get_document(REQUESTS_COL, download_id)
        if not doc:
            return
        if doc.get("status") == DownloadRequestStatus.COMPLETED.value:
            return
        now = _now_iso()
        doc["status"] = DownloadRequestStatus.FAILED.value
        doc["failure_reason"] = reason
        doc["updated_at"] = now
        firebase_service.set_document(REQUESTS_COL, download_id, doc)
        if doc.get("user_id"):
            subscription_service.release_download_reservation(doc["user_id"], download_id)
        self._log_event(
            download_id=download_id,
            resource_id=doc["resource_id"],
            file_id=doc.get("file_id"),
            event_type="failed",
            outcome="failed",
            verification_result="failed",
            access_category=doc.get("access_type", "public"),
            user_id=doc.get("user_id"),
            anonymous_session_id=doc.get("anonymous_session_id"),
            metadata={"reason": reason},
        )

    def get_request_status(self, download_id: str) -> DownloadRequestRecord:
        doc = firebase_service.get_document(REQUESTS_COL, download_id)
        if not doc:
            raise NotFoundError("DownloadRequest", download_id)
        return DownloadRequestRecord(**doc)

    # ------------------------------------------------------------------
    # Admin Overview, Requests, Logs, Files, Review
    # ------------------------------------------------------------------
    def get_overview(self) -> DownloadOverviewStats:
        requests = [DownloadRequestRecord(**d) for d in firebase_service.list_documents(REQUESTS_COL)]
        files = file_storage_service.list_files()
        completed = [r for r in requests if r.status == DownloadRequestStatus.COMPLETED]
        res_counts = Counter(r.resource_id for r in completed)
        top_resources = []
        for rid, cnt in res_counts.most_common(5):
            title = next((r.resource_title for r in completed if r.resource_id == rid and r.resource_title), rid)
            top_resources.append({"resource_id": rid, "title": title, "completed_downloads": cnt})

        return DownloadOverviewStats(
            total_requests=len(requests),
            completed_downloads=len(completed),
            failed_downloads=sum(1 for r in requests if r.status == DownloadRequestStatus.FAILED),
            denied_downloads=sum(1 for r in requests if r.status == DownloadRequestStatus.DENIED),
            in_progress_downloads=sum(
                1 for r in requests if r.status in (DownloadRequestStatus.AUTHORIZED, DownloadRequestStatus.IN_PROGRESS)
            ),
            unique_resources_downloaded=len(res_counts),
            unavailable_files=sum(
                1 for f in files if f.availability_status in (FileAvailabilityStatus.MISSING, FileAvailabilityStatus.ARCHIVED)
            ),
            files_requiring_verification=sum(
                1 for f in files if f.verification_status != FileVerificationStatus.VERIFIED
            ),
            most_downloaded_resources=top_resources,
        )

    def list_requests(
        self,
        *,
        status_filter: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        page_size: int = 25,
    ) -> Tuple[List[DownloadRequestRecord], int]:
        items = [DownloadRequestRecord(**d) for d in firebase_service.list_documents(REQUESTS_COL)]
        if status_filter:
            items = [i for i in items if i.status.value == status_filter]
        if q:
            ql = q.strip().lower()
            items = [
                i
                for i in items
                if ql in i.download_id.lower()
                or ql in i.resource_id.lower()
                or ql in (i.resource_title or "").lower()
                or ql in (i.file_name or "").lower()
            ]
        items.sort(key=lambda i: i.requested_at, reverse=True)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_request_detail(self, download_id: str) -> Dict[str, Any]:
        req = self.get_request_status(download_id)
        logs = [
            DownloadLogRecord(**d)
            for d in firebase_service.list_documents(LOGS_COL)
            if d.get("download_id") == download_id
        ]
        logs.sort(key=lambda l: l.event_timestamp, reverse=True)
        file_check = self.get_latest_file_check(req.file_id) if req.file_id else None
        return {
            "request": req.model_dump(mode="json"),
            "logs": [l.model_dump(mode="json") for l in logs],
            "file_check": file_check.model_dump(mode="json") if file_check else None,
        }

    def list_logs(
        self,
        *,
        outcome: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Tuple[List[DownloadLogRecord], int]:
        items = [DownloadLogRecord(**d) for d in firebase_service.list_documents(LOGS_COL)]
        if outcome:
            items = [i for i in items if i.outcome == outcome]
        items.sort(key=lambda i: i.event_timestamp, reverse=True)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def review_request(
        self, download_id: str, payload: AdminRequestReviewPayload, actor_uid: str
    ) -> DownloadRequestRecord:
        doc = firebase_service.get_document(REQUESTS_COL, download_id)
        if not doc:
            raise NotFoundError("DownloadRequest", download_id)
        doc["notes"] = payload.notes
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(REQUESTS_COL, download_id, doc)

        if payload.disable_resource_downloads:
            catalogue_service.update_resource(
                doc["resource_id"],
                CatalogueResourceUpdate(download_available=False),
                actor_uid=actor_uid,
            )

        self._audit(
            actor_uid,
            "download_request_reviewed",
            download_id,
            {"notes": payload.notes, "disabled_resource": payload.disable_resource_downloads},
        )
        return DownloadRequestRecord(**doc)


download_verification_service = DownloadVerificationService()
