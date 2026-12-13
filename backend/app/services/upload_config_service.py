from datetime import datetime, timezone
from typing import Dict, List, Optional
from uuid import uuid4

from fastapi import HTTPException, status

from app.models.popup_upload import UploadCategoryConfig, UploadSettingsConfig
from app.services.firebase_service import firebase_service

UPLOAD_CONFIG_COL = "upload_settings"
ADMIN_AUDIT_COL = "admin_audit_logs"

_SAFE_EXTENSIONS = {"pdf", "jpg", "jpeg", "png"}
_SAFE_MIME_TYPES = {"application/pdf", "image/jpeg", "image/png"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def default_upload_categories() -> Dict[str, UploadCategoryConfig]:
    return {
        "aadhaar_front": UploadCategoryConfig(
            category="aadhaar_front",
            label="Aadhaar Front Image",
            max_size_mb=3.0,
            allowed_extensions=["jpg", "jpeg", "png", "pdf"],
            allowed_mime_types=["image/jpeg", "image/png", "application/pdf"],
            max_files=1,
            enabled=True,
        ),
        "aadhaar_back": UploadCategoryConfig(
            category="aadhaar_back",
            label="Aadhaar Back Image",
            max_size_mb=3.0,
            allowed_extensions=["jpg", "jpeg", "png", "pdf"],
            allowed_mime_types=["image/jpeg", "image/png", "application/pdf"],
            max_files=1,
            enabled=True,
        ),
        "pan_card": UploadCategoryConfig(
            category="pan_card",
            label="PAN Card Image",
            max_size_mb=3.0,
            allowed_extensions=["jpg", "jpeg", "png", "pdf"],
            allowed_mime_types=["image/jpeg", "image/png", "application/pdf"],
            max_files=1,
            enabled=True,
        ),
        "e_aadhaar": UploadCategoryConfig(
            category="e_aadhaar",
            label="Aadhaar PDF",
            max_size_mb=3.0,
            allowed_extensions=["pdf", "jpg", "jpeg", "png"],
            allowed_mime_types=["application/pdf", "image/jpeg", "image/png"],
            max_files=1,
            enabled=True,
        ),
        "e_pan": UploadCategoryConfig(
            category="e_pan",
            label="PAN PDF",
            max_size_mb=3.0,
            allowed_extensions=["pdf", "jpg", "jpeg", "png"],
            allowed_mime_types=["application/pdf", "image/jpeg", "image/png"],
            max_files=1,
            enabled=True,
        ),
        "other_identity": UploadCategoryConfig(
            category="other_identity",
            label="Other Identity Documents",
            max_size_mb=3.0,
            allowed_extensions=["pdf", "jpg", "jpeg", "png"],
            allowed_mime_types=["application/pdf", "image/jpeg", "image/png"],
            max_files=2,
            enabled=True,
        ),
        "photo": UploadCategoryConfig(
            category="photo",
            label="Profile Photo",
            max_size_mb=3.0,
            allowed_extensions=["jpg", "jpeg", "png"],
            allowed_mime_types=["image/jpeg", "image/png"],
            max_files=1,
            enabled=True,
        ),
        "general": UploadCategoryConfig(
            category="general",
            label="General Customer Documents",
            max_size_mb=3.0,
            allowed_extensions=["pdf", "jpg", "jpeg", "png"],
            allowed_mime_types=["application/pdf", "image/jpeg", "image/png"],
            max_files=5,
            enabled=True,
        ),
    }


class UploadConfigService:
    def get_settings(self) -> UploadSettingsConfig:
        defaults = default_upload_categories()
        doc = firebase_service.get_document(UPLOAD_CONFIG_COL, "default")
        if not doc:
            return UploadSettingsConfig(categories=defaults)
        raw_cats = doc.get("categories") or {}
        merged: Dict[str, UploadCategoryConfig] = {}
        for key, default_cfg in defaults.items():
            if key in raw_cats and isinstance(raw_cats[key], dict):
                try:
                    merged[key] = UploadCategoryConfig(**{**default_cfg.model_dump(), **raw_cats[key]})
                except Exception:
                    merged[key] = default_cfg
            else:
                merged[key] = default_cfg
        return UploadSettingsConfig(
            categories=merged,
            updated_at=doc.get("updated_at"),
            updated_by=doc.get("updated_by"),
        )

    def update_settings(self, payload: UploadSettingsConfig, actor_uid: str) -> UploadSettingsConfig:
        current = self.get_settings()
        updated_cats: Dict[str, UploadCategoryConfig] = dict(current.categories)
        for key, cfg in payload.categories.items():
            if key not in updated_cats:
                continue
            safe_exts = [e.strip().lower().lstrip(".") for e in cfg.allowed_extensions if e.strip().lower().lstrip(".") in _SAFE_EXTENSIONS]
            if not safe_exts:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Category '{key}' must retain at least one safe file extension (pdf, jpg, jpeg, png).",
                )
            safe_mimes = [m.strip().lower() for m in cfg.allowed_mime_types if m.strip().lower() in _SAFE_MIME_TYPES]
            if not safe_mimes:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Category '{key}' must retain at least one safe MIME type.",
                )
            updated_cats[key] = UploadCategoryConfig(
                category=key,
                label=cfg.label or updated_cats[key].label,
                max_size_mb=cfg.max_size_mb,
                allowed_extensions=safe_exts,
                allowed_mime_types=safe_mimes,
                max_files=cfg.max_files,
                enabled=cfg.enabled,
            )

        now = _now_iso()
        new_cfg = UploadSettingsConfig(categories=updated_cats, updated_at=now, updated_by=actor_uid)
        firebase_service.set_document(UPLOAD_CONFIG_COL, "default", new_cfg.model_dump(mode="json"))

        lid = f"aud_{uuid4().hex[:10]}"
        firebase_service.set_document(
            ADMIN_AUDIT_COL,
            lid,
            {
                "audit_id": lid,
                "actor_uid": actor_uid,
                "action": "update_upload_settings",
                "target": "upload_settings:default",
                "details": "Updated customer document upload limits and allowed formats.",
                "timestamp": now,
            },
        )
        return new_cfg

    def resolve_category_for_upload(self, doc_type: str, filename: str) -> UploadCategoryConfig:
        cfg = self.get_settings()
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        # PDF uploads for Aadhaar/PAN use the dedicated PDF limits (default 10 MB)
        if doc_type in ("aadhaar_front", "aadhaar_back") and ext == "pdf":
            return cfg.categories["e_aadhaar"]
        if doc_type == "pan_card" and ext == "pdf":
            return cfg.categories["e_pan"]
        if doc_type in cfg.categories:
            return cfg.categories[doc_type]
        return cfg.categories["general"]

    def validate_upload(
        self,
        doc_type: str,
        filename: str,
        declared_content_type: Optional[str],
        content: bytes,
    ) -> UploadCategoryConfig:
        cat = self.resolve_category_for_upload(doc_type, filename)
        if not cat.enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Uploads for '{cat.label}' are currently disabled by an administrator.",
            )
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if ext not in cat.allowed_extensions:
            allowed_str = ", ".join(e.upper() for e in cat.allowed_extensions)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format for {cat.label}. Permitted formats: {allowed_str}.",
            )
        if declared_content_type:
            ct = declared_content_type.split(";")[0].strip().lower()
            if ct and ct != "application/octet-stream" and ct not in cat.allowed_mime_types:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Unsupported MIME type '{ct}' for {cat.label}.",
                )
        max_bytes = min(int(cat.max_size_mb * 1024 * 1024), 3 * 1024 * 1024)
        if not content or len(content) > max_bytes:
            effective_mb = min(cat.max_size_mb, 3.0)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{cat.label} exceeds the maximum allowed size of {effective_mb:g} MB.",
            )
        return cat


upload_config_service = UploadConfigService()
