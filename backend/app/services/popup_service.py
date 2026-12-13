from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import HTTPException, status

from app.models.popup_upload import (
    PopupAudience,
    PopupCategory,
    PopupCreateRequest,
    PopupRecord,
    PopupUpdateRequest,
)
from app.services.firebase_service import firebase_service

POPUPS_COL = "customer_popups"
ADMIN_AUDIT_COL = "admin_audit_logs"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _seed_default_popups() -> None:
    existing = firebase_service.list_documents(POPUPS_COL)
    if existing:
        return
    now = _now_iso()
    default_id = "pop_identity_upload"
    record = PopupRecord(
        popup_id=default_id,
        category=PopupCategory.IDENTITY_DOCUMENT_UPLOAD,
        title="Identity Document Upload",
        description="Upload your Aadhaar and PAN documents to complete account verification.",
        content="All documents are encrypted and stored securely. Maximum file sizes apply per document type.",
        display_position="center",
        appearance="standard",
        display_frequency="once_per_session",
        target_audience=PopupAudience.UNVERIFIED_KYC,
        priority=1,
        enabled=True,
        published=True,
        is_mandatory=True,
        created_at=now,
        updated_at=now,
        updated_by="system",
    )
    firebase_service.set_document(POPUPS_COL, default_id, record.model_dump(mode="json"))


class PopupService:
    def list_all_admin(self) -> List[PopupRecord]:
        _seed_default_popups()
        docs = firebase_service.list_documents(POPUPS_COL)
        out: List[PopupRecord] = []
        for d in docs:
            try:
                out.append(PopupRecord(**d))
            except Exception:
                continue
        out.sort(key=lambda p: (p.priority, p.updated_at))
        return out

    def list_active_for_customer(
        self,
        *,
        is_authenticated: bool,
        kyc_status: Optional[str],
        has_paid_subscription: bool,
    ) -> List[PopupRecord]:
        _seed_default_popups()
        now_dt = datetime.now(timezone.utc)
        out: List[PopupRecord] = []
        for p in self.list_all_admin():
            if not p.enabled or not p.published:
                continue
            if p.start_date:
                try:
                    start_dt = datetime.fromisoformat(p.start_date.replace("Z", "+00:00"))
                    if start_dt.tzinfo is None:
                        start_dt = start_dt.replace(tzinfo=timezone.utc)
                    if now_dt < start_dt:
                        continue
                except Exception:
                    pass
            if p.end_date:
                try:
                    end_dt = datetime.fromisoformat(p.end_date.replace("Z", "+00:00"))
                    if end_dt.tzinfo is None:
                        end_dt = end_dt.replace(tzinfo=timezone.utc)
                    if now_dt > end_dt:
                        continue
                except Exception:
                    pass
            if p.target_audience == PopupAudience.AUTHENTICATED and not is_authenticated:
                continue
            if p.target_audience == PopupAudience.UNVERIFIED_KYC and (
                not is_authenticated or kyc_status == "approved"
            ):
                continue
            if p.target_audience == PopupAudience.FREE_USERS and (
                not is_authenticated or has_paid_subscription
            ):
                continue
            if p.target_audience == PopupAudience.PAID_USERS and (
                not is_authenticated or not has_paid_subscription
            ):
                continue
            out.append(p)
        return out

    def create_popup(self, payload: PopupCreateRequest, actor_uid: str) -> PopupRecord:
        now = _now_iso()
        pid = f"pop_{uuid4().hex[:10]}"
        record = PopupRecord(
            popup_id=pid,
            **payload.model_dump(),
            is_mandatory=payload.category == PopupCategory.IDENTITY_DOCUMENT_UPLOAD,
            created_at=now,
            updated_at=now,
            updated_by=actor_uid,
        )
        firebase_service.set_document(POPUPS_COL, pid, record.model_dump(mode="json"))
        self._audit(actor_uid, "create_popup", pid, f"Created popup '{record.title}' ({record.category.value}).")
        return record

    def update_popup(self, popup_id: str, payload: PopupUpdateRequest, actor_uid: str) -> PopupRecord:
        doc = firebase_service.get_document(POPUPS_COL, popup_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Popup not found.")
        updates = payload.model_dump(exclude_unset=True)
        doc.update(updates)
        doc["updated_at"] = _now_iso()
        doc["updated_by"] = actor_uid
        record = PopupRecord(**doc)
        firebase_service.set_document(POPUPS_COL, popup_id, record.model_dump(mode="json"))
        self._audit(actor_uid, "update_popup", popup_id, f"Updated popup '{record.title}'.")
        return record

    def set_publish_state(self, popup_id: str, published: bool, actor_uid: str) -> PopupRecord:
        return self.update_popup(popup_id, PopupUpdateRequest(published=published), actor_uid)

    def delete_popup(self, popup_id: str, actor_uid: str) -> None:
        doc = firebase_service.get_document(POPUPS_COL, popup_id)
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Popup not found.")
        if doc.get("is_mandatory") or doc.get("category") == PopupCategory.IDENTITY_DOCUMENT_UPLOAD.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The mandatory Identity Document Upload popup configuration cannot be deleted.",
            )
        firebase_service.delete_document(POPUPS_COL, popup_id)
        self._audit(actor_uid, "delete_popup", popup_id, f"Deleted popup '{doc.get('title', popup_id)}'.")

    def _audit(self, actor_uid: str, action: str, target: str, details: str) -> None:
        lid = f"aud_{uuid4().hex[:10]}"
        firebase_service.set_document(
            ADMIN_AUDIT_COL,
            lid,
            {
                "audit_id": lid,
                "actor_uid": actor_uid,
                "action": action,
                "target": target,
                "details": details,
                "timestamp": _now_iso(),
            },
        )


popup_service = PopupService()
