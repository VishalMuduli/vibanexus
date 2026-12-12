from datetime import datetime, timezone
import hashlib
import io
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
import xml.etree.ElementTree as ET
import zipfile

from fastapi import HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.core.config import get_settings

from app.models.file_storage import (
    FileAvailabilityStatus,
    FileUploadLogRecord,
    FileValidationReport,
    FileValidationStatus,
    FileVerificationStatus,
    ResourceFileRecord,
    ResourceFileUpdate,
    StorageSettingsConfig,
    StorageSummaryResponse,
)
from app.models.resource import CatalogueResourceUpdate
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service

try:
    from shapely.geometry import shape
except ImportError:  # pragma: no cover
    shape = None

try:
    import rasterio
except ImportError:  # pragma: no cover
    rasterio = None

FILES_COL = "resource_files"
REPORTS_COL = "file_validation_reports"
LOGS_COL = "file_upload_logs"
SETTINGS_COL = "storage_settings"
VERSIONS_COL = "resource_versions"
AUDIT_COL = "audit_logs"
GLOBAL_DOC = "global"

BLOCKED_EXTENSIONS = {
    ".exe", ".bat", ".cmd", ".sh", ".ps1", ".msi", ".dll", ".vbs", ".js", ".py", ".php", ".jar", ".com", ".scr"
}
EXECUTABLE_MAGIC = (b"MZ\x90\x00", b"\x7fELF", b"\xcf\xfa\xed\xfe", b"\xfe\xed\xfa\xce")

_BYTES_CACHE: Dict[str, bytes] = {}
_CHUNK_BUFFERS: Dict[str, Dict[int, bytes]] = {}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_filename(name: str) -> str:
    base = name.replace("\\", "/").split("/")[-1]
    clean = re.sub(r"[^a-zA-Z0-9._-]", "_", base).strip("._")
    return clean[:120] or "upload_file"


def _safe_rel_path(rel_path: Optional[str]) -> Optional[str]:
    if not rel_path:
        return None
    parts = [p for p in rel_path.replace("\\", "/").split("/") if p and p not in (".", "..")]
    clean = "/".join(re.sub(r"[^a-zA-Z0-9._-]", "_", p) for p in parts)
    return clean[:300] or None


def _sanitize_svg(content: bytes) -> Tuple[bytes, bool]:
    """Remove script tags, foreignObject, inline event handlers, and javascript: URIs from SVG."""
    try:
        text = content.decode("utf-8", errors="replace")
    except Exception:
        return content, False
    orig = text
    text = re.sub(r"(?is)<script\b[^>]*>.*?</script>", "", text)
    text = re.sub(r"(?is)<foreignObject\b[^>]*>.*?</foreignObject>", "", text)
    text = re.sub(r'(?i)\son[a-z]+\s*=\s*("[^"]*"|\'[^\']*\'|[^\s>]+)', "", text)
    text = re.sub(r"(?i)javascript\s*:", "", text)
    text = re.sub(r"(?i)data\s*:\s*text/html", "", text)
    return text.encode("utf-8"), (text != orig)


def _detect_magic_format(ext: str, content: bytes) -> str:
    if content.startswith(b"%PDF-"):
        return "PDF"
    if content.startswith(b"II*\x00") or content.startswith(b"MM\x00*"):
        return "GEOTIFF"
    if content.startswith(b"PK\x03\x04"):
        if ext == ".kmz":
            return "KMZ"
        if ext in (".docx", ".xlsx", ".pptx"):
            return ext.lstrip(".").upper()
        return "ZIP"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG"
    if content.startswith(b"\xff\xd8\xff"):
        return "JPEG"
    if content.startswith(b"BM"):
        return "BMP"
    if content.startswith((b"GIF87a", b"GIF89a")):
        return "GIF"
    if content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        return "WEBP"
    if content.startswith(b"SQLite format 3\x00"):
        return "GPKG"
    if content.startswith(b"\x00\x00\x00\x0cjP"):
        return "JP2"
    if content.startswith(b"\x89HDF\r\n\x1a\n"):
        return "HDF5"
    if content.startswith((b"CDF\x01", b"CDF\x02")):
        return "NETCDF"
    if content.startswith(b"7z\xbc\xaf'\x1c"):
        return "7Z"
    if content.startswith(b"Rar!\x1a\x07"):
        return "RAR"
    if content.startswith(b"LASF"):
        return "LAS"
    head_l = content[:512].lstrip().lower()
    if ext == ".svg" or b"<svg" in head_l:
        return "SVG"
    if head_l.startswith(b"<?xml") or head_l.startswith(b"<"):
        if ext in (".kml", ".gml", ".gpx", ".vrt", ".xml"):
            return ext.lstrip(".").upper()
    if ext in (".geojson", ".json"):
        return "GEOJSON"
    return ext.lstrip(".").upper() or "OTHER"


class FileStorageService:
    def get_file_bytes(self, file_id: str, storage_path: Optional[str] = None) -> Optional[bytes]:
        """Retrieve actual bytes from Firebase Storage or local staging cache."""
        if storage_path:
            remote = firebase_service.download_storage_bytes(storage_path)
            if remote is not None:
                return remote
        return _BYTES_CACHE.get(file_id)

    def get_settings(self) -> StorageSettingsConfig:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_DOC)
        return StorageSettingsConfig(**doc) if doc else StorageSettingsConfig()

    def update_settings(self, payload: StorageSettingsConfig) -> StorageSettingsConfig:
        firebase_service.set_document(SETTINGS_COL, GLOBAL_DOC, payload.model_dump())
        return payload

    async def upload_file(
        self,
        *,
        resource_id: Optional[str] = None,
        file: UploadFile,
        is_primary: bool = True,
        crs: Optional[str] = None,
        actor_uid: str = "admin",
        relative_path: Optional[str] = None,
        allow_any_format: bool = True,
    ) -> Dict[str, Any]:
        orig_name = file.filename or "dataset.bin"
        content = await file.read()
        return await run_in_threadpool(
            self._finalize_upload_bytes,
            resource_id=resource_id,
            orig_name=orig_name,
            content=content,
            content_type=file.content_type or "application/octet-stream",
            is_primary=is_primary,
            crs=crs,
            actor_uid=actor_uid,
            relative_path=relative_path,
            allow_any_format=allow_any_format,
        )

    async def upload_chunk(
        self,
        *,
        upload_id: str,
        chunk_index: int,
        total_chunks: int,
        filename: str,
        chunk: UploadFile,
        resource_id: Optional[str] = None,
        is_primary: bool = True,
        crs: Optional[str] = None,
        relative_path: Optional[str] = None,
        allow_any_format: bool = True,
        actor_uid: str = "admin",
    ) -> Dict[str, Any]:
        if total_chunks < 1 or chunk_index < 0 or chunk_index >= total_chunks:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid chunk index or total_chunks.")
        part = await chunk.read()
        buf = _CHUNK_BUFFERS.setdefault(upload_id, {})
        buf[chunk_index] = part

        if len(buf) < total_chunks:
            return {
                "completed": False,
                "upload_id": upload_id,
                "received_chunks": len(buf),
                "total_chunks": total_chunks,
            }

        ordered = [buf[i] for i in range(total_chunks) if i in buf]
        _CHUNK_BUFFERS.pop(upload_id, None)
        if len(ordered) != total_chunks:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing chunks during assembly.")
        full_content = b"".join(ordered)
        res = await run_in_threadpool(
            self._finalize_upload_bytes,
            resource_id=resource_id,
            orig_name=filename or "dataset.bin",
            content=full_content,
            content_type=chunk.content_type or "application/octet-stream",
            is_primary=is_primary,
            crs=crs,
            actor_uid=actor_uid,
            relative_path=relative_path,
            allow_any_format=allow_any_format,
        )
        return {"completed": True, **res}

    def _finalize_upload_bytes(
        self,
        *,
        resource_id: Optional[str],
        orig_name: str,
        content: bytes,
        content_type: str,
        is_primary: bool,
        crs: Optional[str],
        actor_uid: str,
        relative_path: Optional[str],
        allow_any_format: bool,
    ) -> Dict[str, Any]:
        target_resource_id = (resource_id or "").strip() or "direct_upload"
        if target_resource_id != "direct_upload":
            catalogue_service.get_resource(target_resource_id, public_only=False)
        settings = self.get_settings()

        ext = f".{orig_name.rsplit('.', 1)[-1].lower()}" if "." in orig_name else ""
        if ext in BLOCKED_EXTENSIONS or (
            not allow_any_format and settings.allowed_extensions and ext not in settings.allowed_extensions
        ):
            self._log_upload(target_resource_id, orig_name, actor_uid, "failed", error=f"Disallowed file extension: {ext}")
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File extension '{ext}' is not permitted.",
            )

        if not content:
            self._log_upload(target_resource_id, orig_name, actor_uid, "failed", error="Empty file")
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

        if any(content.startswith(sig) for sig in EXECUTABLE_MAGIC):
            self._log_upload(target_resource_id, orig_name, actor_uid, "failed", error="Executable magic header rejected")
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Executable binary contents are strictly prohibited.",
            )

        if not allow_any_format:
            max_bytes = settings.max_file_size_mb * 1024 * 1024
            if len(content) > max_bytes:
                self._log_upload(target_resource_id, orig_name, actor_uid, "failed", error="Exceeds size limit")
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail=f"File exceeds configured limit of {settings.max_file_size_mb} MB.",
                )

        detected_fmt = _detect_magic_format(ext, content)
        svg_sanitized = False
        if detected_fmt == "SVG":
            content, svg_sanitized = _sanitize_svg(content)

        checksum = hashlib.sha256(content).hexdigest()
        file_id = f"fil_{uuid4().hex[:12]}"
        safe_name = _safe_filename(orig_name)
        safe_rel = _safe_rel_path(relative_path)
        stored_name = f"{file_id}_{safe_name}"
        storage_path = (
            f"direct_uploads/{file_id}/{safe_rel or safe_name}"
            if target_resource_id == "direct_upload"
            else f"resources/{target_resource_id}/files/{file_id}/{safe_rel or safe_name}"
        )

        uploaded_url = firebase_service.upload_bytes(
            storage_path, content, content_type=content_type
        )
        if len(content) <= 50 * 1024 * 1024:
            _BYTES_CACHE[file_id] = content
        else:
            local_dir = Path(get_settings().GIS_TEMP_DIR) / "uploads"
            local_dir.mkdir(parents=True, exist_ok=True)
            (local_dir / stored_name).write_bytes(content)

        now = _now_iso()
        record = ResourceFileRecord(
            file_id=file_id,
            resource_id=target_resource_id,
            original_filename=orig_name,
            stored_filename=stored_name,
            file_extension=ext,
            detected_format=detected_fmt,
            mime_type=content_type,
            file_size_bytes=len(content),
            checksum_sha256=checksum,
            storage_provider="firebase_storage" if firebase_service.is_initialized else "local_staging",
            storage_path=storage_path,
            is_primary=is_primary,
            relative_path=safe_rel,
            crs=crs,
            validation_status=FileValidationStatus.VALIDATION_PENDING,
            verification_status=FileVerificationStatus.VERIFICATION_REQUIRED,
            availability_status=FileAvailabilityStatus.UPLOADED,
            malware_scan_status="not_configured",
            uploaded_by=actor_uid,
            uploaded_at=now,
            updated_at=now,
        )
        firebase_service.set_document(FILES_COL, file_id, record.model_dump(mode="json"))

        # Validate actual bytes immediately and store report
        report = self._run_validation(record, content, settings, svg_sanitized=svg_sanitized)
        record.validation_status = FileValidationStatus.VALID if report.is_valid else FileValidationStatus.INVALID
        record.gis_metadata = {
            k: v
            for k, v in report.details.items()
            if k in ("crs", "bbox", "geometry_type", "feature_count", "width", "height", "bands", "nodata", "archive_type")
        }
        if not record.crs and isinstance(report.details.get("crs"), str):
            record.crs = report.details["crs"]
        record.updated_at = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, record.model_dump(mode="json"))

        # Record version entry
        vid = f"rver-{uuid4().hex[:10]}"
        firebase_service.set_document(
            VERSIONS_COL,
            vid,
            {
                "version_id": vid,
                "resource_id": target_resource_id,
                "file_id": file_id,
                "version_number": f"v{len(self.list_file_versions(file_id)) + 1}.0",
                "original_filename": orig_name,
                "checksum_sha256": checksum,
                "file_size_bytes": len(content),
                "change_summary": f"Uploaded {orig_name}",
                "uploaded_by": actor_uid,
                "verification_status": "verification_required",
                "created_at": now,
            },
        )

        # Update resource file size / download URL if primary and linked to a catalogue resource
        if target_resource_id != "direct_upload" and is_primary and uploaded_url:
            catalogue_service.update_resource(
                target_resource_id,
                CatalogueResourceUpdate(download_url=uploaded_url, download_available=True),
                actor_uid=actor_uid,
            )

        self._log_upload(
            target_resource_id,
            orig_name,
            actor_uid,
            "success",
            file_id=file_id,
            validation_result=record.validation_status.value,
            storage_path=storage_path,
            size_bytes=len(content),
            checksum=checksum,
        )
        return {"file": record, "validation_report": report}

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

    def _run_validation(
        self,
        record: ResourceFileRecord,
        content: bytes,
        settings: StorageSettingsConfig,
        *,
        svg_sanitized: bool = False,
    ) -> FileValidationReport:
        errors: List[str] = []
        warnings: List[str] = ["Malware scanning is not configured; file was not scanned for malware."]
        details: Dict[str, Any] = {"size_bytes": len(content), "checksum_sha256": record.checksum_sha256}
        if svg_sanitized:
            details["svg_sanitized"] = True
            warnings.append("SVG content was sanitized to remove active scripts or unsafe event attributes.")
        fmt = record.detected_format

        if fmt in ("ZIP", "KMZ"):
            try:
                with zipfile.ZipFile(io.BytesIO(content)) as zf:
                    infos = zf.infolist()
                    if len(infos) > settings.max_zip_entries:
                        errors.append(f"Archive contains {len(infos)} entries, exceeding max {settings.max_zip_entries}.")
                    total_uncompressed = sum(i.file_size for i in infos)
                    if total_uncompressed > settings.max_zip_expansion_mb * 1024 * 1024:
                        errors.append("Archive expansion size exceeds configured limit.")
                    names = []
                    for i in infos:
                        if i.filename.startswith("/") or ".." in i.filename.replace("\\", "/").split("/"):
                            errors.append(f"Unsafe archive path detected: {i.filename}")
                        names.append(i.filename)
                    details["archive_entries"] = len(names)
                    lower_names = {n.lower() for n in names}
                    if any(n.endswith(".shp") for n in lower_names):
                        details["archive_type"] = "shapefile_package"
                        has_shx = any(n.endswith(".shx") for n in lower_names)
                        has_dbf = any(n.endswith(".dbf") for n in lower_names)
                        has_prj = any(n.endswith(".prj") for n in lower_names)
                        if not (has_shx and has_dbf):
                            errors.append("Shapefile ZIP is missing required .shx or .dbf companion files.")
                        if not has_prj:
                            warnings.append("Shapefile ZIP has no .prj file; CRS is unknown.")
                    elif fmt == "KMZ":
                        if not any(n.endswith(".kml") for n in lower_names):
                            errors.append("KMZ archive does not contain a .kml document.")
            except zipfile.BadZipFile:
                errors.append("Corrupted or invalid ZIP/KMZ archive.")
        elif fmt == "GEOJSON":
            try:
                parsed = json.loads(content.decode("utf-8"))
                features = parsed.get("features") if parsed.get("type") == "FeatureCollection" else [parsed]
                details["feature_count"] = len(features) if isinstance(features, list) else 0
                if shape is not None and isinstance(features, list) and features:
                    g = features[0].get("geometry") if isinstance(features[0], dict) else None
                    if g:
                        s = shape(g)
                        details["geometry_type"] = g.get("type")
                        details["bbox"] = [round(v, 6) for v in s.bounds]
                        if not s.is_valid:
                            errors.append("GeoJSON geometry failed Shapely topological validity check.")
            except Exception as exc:
                errors.append(f"Invalid GeoJSON: {exc}")
        elif fmt == "PDF":
            if not content.startswith(b"%PDF-"):
                errors.append("File does not have a valid %PDF- signature.")
            elif b"/Encrypt" in content[:4096]:
                warnings.append("PDF appears encrypted or password-protected.")
        elif fmt == "GEOTIFF":
            if not (content.startswith(b"II*\x00") or content.startswith(b"MM\x00*")):
                errors.append("Invalid TIFF/GeoTIFF header signature.")
            elif rasterio is not None:
                try:
                    with rasterio.MemoryFile(content) as mem:
                        with mem.open() as ds:
                            details["width"] = ds.width
                            details["height"] = ds.height
                            details["bands"] = ds.count
                            if ds.nodata is not None:
                                details["nodata"] = str(ds.nodata)
                            if ds.crs:
                                details["crs"] = str(ds.crs)
                            if ds.bounds:
                                details["bbox"] = [round(v, 6) for v in ds.bounds]
                except Exception as exc:
                    warnings.append(f"Rasterio metadata inspection skipped: {exc}")
            if not record.crs and "crs" not in details:
                warnings.append("CRS not verified from GeoTIFF metadata; verify projection manually.")
        elif fmt in ("KML", "GPX", "GML", "VRT", "XML", "SVG"):
            try:
                root = ET.fromstring(content.decode("utf-8", errors="replace"))
                details["xml_root"] = root.tag
                if fmt in ("KML", "GPX"):
                    details["crs"] = "EPSG:4326"
            except Exception as exc:
                errors.append(f"Invalid {fmt} XML structure: {exc}")

        report = FileValidationReport(
            report_id=f"rep_{uuid4().hex[:10]}",
            file_id=record.file_id,
            is_valid=len(errors) == 0,
            detected_format=fmt,
            details=details,
            warnings=warnings,
            errors=errors,
            validated_at=_now_iso(),
        )
        firebase_service.set_document(REPORTS_COL, record.file_id, report.model_dump())
        return report

    def list_files(
        self,
        *,
        resource_id: Optional[str] = None,
        fmt: Optional[str] = None,
        status_filter: Optional[str] = None,
    ) -> List[ResourceFileRecord]:
        docs = firebase_service.list_documents(FILES_COL)
        if resource_id:
            docs = [d for d in docs if d.get("resource_id") == resource_id]
        if fmt:
            docs = [d for d in docs if str(d.get("detected_format", "")).upper() == fmt.strip().upper()]
        if status_filter:
            docs = [
                d for d in docs
                if d.get("verification_status") == status_filter or d.get("availability_status") == status_filter
            ]
        docs.sort(key=lambda d: str(d.get("uploaded_at", "")), reverse=True)
        return [ResourceFileRecord(**d) for d in docs]

    def get_file(self, file_id: str) -> ResourceFileRecord:
        doc = firebase_service.get_document(FILES_COL, file_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File record not found.")
        return ResourceFileRecord(**doc)

    def get_validation_report(self, file_id: str) -> Optional[FileValidationReport]:
        self.get_file(file_id)
        doc = firebase_service.get_document(REPORTS_COL, file_id)
        return FileValidationReport(**doc) if doc else None

    def update_file(self, file_id: str, payload: ResourceFileUpdate) -> ResourceFileRecord:
        existing = self.get_file(file_id).model_dump(mode="json")
        existing.update(payload.model_dump(exclude_unset=True, mode="json"))
        existing["updated_at"] = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, existing)
        return ResourceFileRecord(**existing)

    def validate_file(self, file_id: str) -> FileValidationReport:
        rec = self.get_file(file_id)
        content = _BYTES_CACHE.get(file_id)
        if not content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File bytes are not cached in memory for re-validation.",
            )
        report = self._run_validation(rec, content, self.get_settings())
        doc = rec.model_dump(mode="json")
        doc["validation_status"] = FileValidationStatus.VALID.value if report.is_valid else FileValidationStatus.INVALID.value
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, doc)
        return report

    def verify_file(self, file_id: str, decision: str, reason: Optional[str], actor_uid: str) -> ResourceFileRecord:
        doc = self.get_file(file_id).model_dump(mode="json")
        if decision == "verified":
            if doc.get("validation_status") != FileValidationStatus.VALID.value:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must pass validation before verification.")
            doc["verification_status"] = FileVerificationStatus.VERIFIED.value
            doc["availability_status"] = FileAvailabilityStatus.AVAILABLE.value
            doc["rejection_reason"] = None
        else:
            doc["verification_status"] = FileVerificationStatus.REJECTED.value
            doc["rejection_reason"] = reason or "Rejected during review."
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, doc)
        return ResourceFileRecord(**doc)

    def archive_file(self, file_id: str) -> ResourceFileRecord:
        doc = self.get_file(file_id).model_dump(mode="json")
        res = catalogue_service.get_resource(doc["resource_id"], public_only=False)
        if res.resource_status.value == "published" and doc.get("is_primary"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot archive primary file of a published resource. Unpublish or attach a replacement first.",
            )
        doc["availability_status"] = FileAvailabilityStatus.ARCHIVED.value
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, doc)
        return ResourceFileRecord(**doc)

    def restore_file(self, file_id: str) -> ResourceFileRecord:
        doc = self.get_file(file_id).model_dump(mode="json")
        doc["availability_status"] = FileAvailabilityStatus.AVAILABLE.value
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(FILES_COL, file_id, doc)
        return ResourceFileRecord(**doc)

    async def replace_file(
        self,
        *,
        file_id: str,
        file: UploadFile,
        crs: Optional[str],
        actor_uid: str,
    ) -> Dict[str, Any]:
        existing = self.get_file(file_id)
        settings = self.get_settings()
        orig_name = file.filename or existing.original_filename
        ext = f".{orig_name.rsplit('.', 1)[-1].lower()}" if "." in orig_name else ""
        if ext in BLOCKED_EXTENSIONS or (settings.allowed_extensions and ext not in settings.allowed_extensions):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"File extension '{ext}' is not permitted.")

        content = await file.read()
        if not content:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Replacement file is empty.")
        if any(content.startswith(sig) for sig in EXECUTABLE_MAGIC):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Executable binary contents are strictly prohibited.")
        if len(content) > settings.max_file_size_mb * 1024 * 1024:
            raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Replacement file exceeds configured limit.")

        detected_fmt = _detect_magic_format(ext, content)
        svg_sanitized = False
        if detected_fmt == "SVG":
            content, svg_sanitized = _sanitize_svg(content)

        checksum = hashlib.sha256(content).hexdigest()
        safe_name = _safe_filename(orig_name)
        storage_path = f"resources/{existing.resource_id}/files/{file_id}/{safe_name}"
        firebase_service.upload_bytes(
            storage_path, content, content_type=file.content_type or "application/octet-stream"
        )
        _BYTES_CACHE[file_id] = content

        now = _now_iso()
        doc = existing.model_dump(mode="json")
        doc.update(
            {
                "original_filename": orig_name,
                "stored_filename": f"{file_id}_{safe_name}",
                "file_extension": ext,
                "detected_format": detected_fmt,
                "mime_type": file.content_type or existing.mime_type,
                "file_size_bytes": len(content),
                "checksum_sha256": checksum,
                "storage_path": storage_path,
                "crs": crs or existing.crs,
                "verification_status": FileVerificationStatus.VERIFICATION_REQUIRED.value,
                "availability_status": FileAvailabilityStatus.UPLOADED.value,
                "updated_at": now,
            }
        )
        rec = ResourceFileRecord(**doc)
        report = self._run_validation(rec, content, settings, svg_sanitized=svg_sanitized)
        rec.validation_status = FileValidationStatus.VALID if report.is_valid else FileValidationStatus.INVALID
        firebase_service.set_document(FILES_COL, file_id, rec.model_dump(mode="json"))

        vid = f"rver-{uuid4().hex[:10]}"
        firebase_service.set_document(
            VERSIONS_COL,
            vid,
            {
                "version_id": vid,
                "resource_id": existing.resource_id,
                "file_id": file_id,
                "version_number": f"v{len(self.list_file_versions(file_id)) + 1}.0",
                "original_filename": orig_name,
                "checksum_sha256": checksum,
                "file_size_bytes": len(content),
                "change_summary": f"Replaced with {orig_name}",
                "uploaded_by": actor_uid,
                "verification_status": "verification_required",
                "created_at": now,
            },
        )
        self._log_upload(
            existing.resource_id,
            orig_name,
            actor_uid,
            "success",
            file_id=file_id,
            validation_result=rec.validation_status.value,
            storage_path=storage_path,
            size_bytes=len(content),
            checksum=checksum,
        )
        self._audit(actor_uid, "file_replaced", file_id, {"original_filename": orig_name, "checksum": checksum})
        return {"file": rec, "validation_report": report}

    def delete_file(self, file_id: str, actor_uid: str) -> Dict[str, Any]:
        rec = self.get_file(file_id)
        _BYTES_CACHE.pop(file_id, None)
        firebase_service.delete_document(FILES_COL, file_id)
        self._audit(
            actor_uid,
            "file_deleted",
            file_id,
            {"resource_id": rec.resource_id, "original_filename": rec.original_filename},
        )
        return {"deleted": True, "file_id": file_id}

    def link_file_to_resource(self, file_id: str, resource_id: str, actor_uid: str) -> ResourceFileRecord:
        catalogue_service.get_resource(resource_id, public_only=False)
        doc = self.get_file(file_id).model_dump(mode="json")
        now = _now_iso()
        doc["resource_id"] = resource_id
        doc["updated_at"] = now
        firebase_service.set_document(FILES_COL, file_id, doc)

        catalogue_service.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                download_available=True,
                preview_available=doc.get("detected_format") in ("GEOJSON", "KML", "KMZ", "GEOTIFF", "PNG", "JPEG", "SVG"),
                crs=doc.get("crs"),
            ),
            actor_uid=actor_uid,
        )
        self._audit(
            actor_uid,
            "file_linked_to_resource",
            file_id,
            {"resource_id": resource_id, "original_filename": doc.get("original_filename")},
        )
        return ResourceFileRecord(**doc)

    def list_file_versions(self, file_id: str) -> List[Dict[str, Any]]:
        docs = [d for d in firebase_service.list_documents(VERSIONS_COL) if d.get("file_id") == file_id]
        docs.sort(key=lambda d: str(d.get("created_at", "")), reverse=True)
        return docs

    def list_upload_logs(self) -> List[FileUploadLogRecord]:
        docs = firebase_service.list_documents(LOGS_COL)
        docs.sort(key=lambda d: str(d.get("timestamp", "")), reverse=True)
        return [FileUploadLogRecord(**d) for d in docs]

    def get_storage_summary(self) -> StorageSummaryResponse:
        files = self.list_files()
        by_fmt: Dict[str, int] = {}
        total_bytes = 0
        archived = 0
        missing = 0
        unverified = 0
        for f in files:
            total_bytes += f.file_size_bytes
            by_fmt[f.detected_format] = by_fmt.get(f.detected_format, 0) + 1
            if f.availability_status == FileAvailabilityStatus.ARCHIVED:
                archived += 1
            if f.availability_status == FileAvailabilityStatus.MISSING:
                missing += 1
            if f.verification_status != FileVerificationStatus.VERIFIED:
                unverified += 1
        return StorageSummaryResponse(
            total_files=len(files),
            total_bytes=total_bytes,
            by_format=by_fmt,
            archived_files=archived,
            missing_files=missing,
            unverified_files=unverified,
            storage_provider="firebase_storage" if firebase_service.is_initialized else "local_staging",
        )

    def _log_upload(
        self,
        resource_id: str,
        filename: str,
        actor_uid: str,
        result: str,
        *,
        file_id: Optional[str] = None,
        validation_result: Optional[str] = None,
        storage_path: Optional[str] = None,
        size_bytes: int = 0,
        checksum: Optional[str] = None,
        error: Optional[str] = None,
    ) -> None:
        uid = f"ulog_{uuid4().hex[:10]}"
        rec = FileUploadLogRecord(
            upload_id=uid,
            file_id=file_id,
            resource_id=resource_id,
            original_filename=filename,
            uploaded_by=actor_uid,
            upload_result=result,
            validation_result=validation_result,
            storage_path=storage_path,
            file_size_bytes=size_bytes,
            checksum_sha256=checksum,
            error_details=error,
            timestamp=_now_iso(),
        )
        firebase_service.set_document(LOGS_COL, uid, rec.model_dump())


file_storage_service = FileStorageService()
