from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from app.core.exceptions import BadRequestError, NotFoundError
from app.models.download_verification import AvailabilityCheckStatus
from app.models.file_storage import FileValidationStatus
from app.models.resource import CatalogueResourceUpdate, ResourceStatus, VerificationStatus
from app.models.resource_update import (
    ResourceChangeLogRecord,
    ResourceUpdateCreate,
    ResourceUpdatePatch,
    ResourceUpdateRecord,
    ResourceUpdateSettingsConfig,
    ResourceVersionRecord,
    UpdateApprovalStatus,
    UpdateDecisionPayload,
    UpdateNotificationRecord,
    UpdateType,
    UpdateVerificationStatus,
)
from app.services.catalogue_service import catalogue_service
from app.services.download_verification_service import download_verification_service
from app.services.file_storage_service import file_storage_service
from app.services.firebase_service import firebase_service

UPDATES_COL = "resource_updates"
VERSIONS_COL = "resource_versions"
CHANGES_COL = "resource_change_logs"
NOTIFS_COL = "resource_update_notifications"
SETTINGS_COL = "resource_update_settings"
AUDIT_COL = "audit_logs"
GLOBAL_DOC = "global"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ResourceUpdateService:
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

    def _notify(self, event_type: str, update_id: str, resource_id: str, title: str, message: str) -> None:
        cfg = self.get_settings()
        if not cfg.in_app_notifications_enabled:
            return
        nid = f"unot_{uuid4().hex[:10]}"
        rec = UpdateNotificationRecord(
            notification_id=nid,
            event_type=event_type,
            update_id=update_id,
            resource_id=resource_id,
            title=title,
            message=message,
            created_at=_now_iso(),
        )
        firebase_service.set_document(NOTIFS_COL, nid, rec.model_dump(mode="json"))

    # ------------------------------------------------------------------
    # Settings & Notifications
    # ------------------------------------------------------------------
    def get_settings(self) -> ResourceUpdateSettingsConfig:
        doc = firebase_service.get_document(SETTINGS_COL, GLOBAL_DOC)
        return ResourceUpdateSettingsConfig(**doc) if doc else ResourceUpdateSettingsConfig()

    def update_settings(self, payload: ResourceUpdateSettingsConfig, actor_uid: str) -> ResourceUpdateSettingsConfig:
        payload.updated_by = actor_uid
        payload.updated_at = _now_iso()
        firebase_service.set_document(SETTINGS_COL, GLOBAL_DOC, payload.model_dump(mode="json"))
        self._audit(actor_uid, "resource_update_settings_updated", GLOBAL_DOC, payload.model_dump(mode="json"))
        return payload

    def list_notifications(self) -> List[UpdateNotificationRecord]:
        docs = [UpdateNotificationRecord(**d) for d in firebase_service.list_documents(NOTIFS_COL)]
        docs.sort(key=lambda n: n.created_at, reverse=True)
        return docs[:50]

    # ------------------------------------------------------------------
    # Change Detection
    # ------------------------------------------------------------------
    def _detect_metadata_changes(
        self, res_dict: Dict[str, Any], updated_metadata: Dict[str, Any]
    ) -> Dict[str, Dict[str, Any]]:
        changes: Dict[str, Dict[str, Any]] = {}
        for k, new_val in updated_metadata.items():
            old_val = res_dict.get(k)
            if old_val != new_val:
                changes[k] = {"previous": old_val, "new": new_val}
        return changes

    def _detect_file_changes(self, resource_id: str, new_file_ids: List[str]) -> List[Dict[str, Any]]:
        existing_files = file_storage_service.list_files(resource_id=resource_id)
        existing_by_id = {f.file_id: f for f in existing_files}
        existing_checksums = {f.checksum_sha256: f for f in existing_files if f.checksum_sha256}
        changes: List[Dict[str, Any]] = []

        for fid in new_file_ids:
            frec = file_storage_service.get_file(fid)
            if fid in existing_by_id:
                changes.append(
                    {
                        "file_id": fid,
                        "filename": frec.original_filename,
                        "change": "identical",
                        "checksum_sha256": frec.checksum_sha256,
                        "size_bytes": frec.file_size_bytes,
                        "format": frec.detected_format,
                    }
                )
            elif frec.checksum_sha256 in existing_checksums:
                prev = existing_checksums[frec.checksum_sha256]
                changes.append(
                    {
                        "file_id": fid,
                        "filename": frec.original_filename,
                        "change": "identical_content_renamed" if prev.original_filename != frec.original_filename else "identical",
                        "checksum_sha256": frec.checksum_sha256,
                        "size_bytes": frec.file_size_bytes,
                        "format": frec.detected_format,
                    }
                )
            else:
                changes.append(
                    {
                        "file_id": fid,
                        "filename": frec.original_filename,
                        "change": "replaced_or_added" if existing_files else "new_file",
                        "checksum_sha256": frec.checksum_sha256,
                        "size_bytes": frec.file_size_bytes,
                        "format": frec.detected_format,
                    }
                )
        return changes

    # ------------------------------------------------------------------
    # Update Registration, Listing, Patch, Delete
    # ------------------------------------------------------------------
    def create_update(self, payload: ResourceUpdateCreate, actor_uid: str) -> ResourceUpdateRecord:
        res = catalogue_service.get_resource(payload.resource_id, public_only=False)
        res_dict = res.model_dump(mode="json")

        # Prevent duplicate pending update for same resource & version
        existing = [
            d
            for d in firebase_service.list_documents(UPDATES_COL)
            if d.get("resource_id") == payload.resource_id
            and d.get("new_version") == payload.new_version
            and d.get("approval_status") in (UpdateApprovalStatus.DRAFT.value, UpdateApprovalStatus.PENDING_APPROVAL.value)
        ]
        if existing:
            raise BadRequestError(
                f"A pending update for resource '{payload.resource_id}' version '{payload.new_version}' already exists."
            )

        meta_changes = self._detect_metadata_changes(res_dict, payload.updated_metadata)
        file_changes = self._detect_file_changes(payload.resource_id, payload.associated_file_ids)
        versions = self.list_versions(payload.resource_id)
        prev_ver_id = versions[0].version_id if versions else None
        prev_ver_num = versions[0].version_number if versions else (res.version or "1.0")

        now = _now_iso()
        uid = f"rupd_{uuid4().hex[:12]}"
        rec = ResourceUpdateRecord(
            update_id=uid,
            resource_id=payload.resource_id,
            resource_title=res.title,
            update_type=payload.update_type,
            previous_version=prev_ver_num,
            new_version=payload.new_version,
            previous_version_id=prev_ver_id,
            update_description=payload.update_description,
            update_reason=payload.update_reason,
            metadata_changes=meta_changes,
            file_changes=file_changes,
            associated_file_ids=payload.associated_file_ids,
            verification_status=UpdateVerificationStatus.PENDING_VERIFICATION,
            approval_status=UpdateApprovalStatus.PENDING_APPROVAL,
            internal_remarks=payload.internal_remarks,
            submitted_by=actor_uid,
            submitted_at=now,
            created_at=now,
            updated_at=now,
        )
        firebase_service.set_document(UPDATES_COL, uid, rec.model_dump(mode="json"))
        self._notify(
            "update_submitted",
            uid,
            payload.resource_id,
            f"Update Submitted: {res.title}",
            f"Version {payload.new_version} ({payload.update_type.value}) submitted for verification.",
        )
        self._audit(actor_uid, "resource_update_submitted", uid, {"resource_id": payload.resource_id, "version": payload.new_version})
        return rec

    def list_updates(
        self,
        *,
        approval_status: Optional[str] = None,
        verification_status: Optional[str] = None,
        resource_id: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        page_size: int = 25,
    ) -> Tuple[List[ResourceUpdateRecord], int]:
        items = [ResourceUpdateRecord(**d) for d in firebase_service.list_documents(UPDATES_COL)]
        if approval_status:
            items = [i for i in items if i.approval_status.value == approval_status]
        if verification_status:
            items = [i for i in items if i.verification_status.value == verification_status]
        if resource_id:
            items = [i for i in items if i.resource_id == resource_id]
        if q:
            ql = q.strip().lower()
            items = [
                i
                for i in items
                if ql in i.update_id.lower()
                or ql in i.resource_id.lower()
                or ql in i.resource_title.lower()
                or ql in i.update_description.lower()
            ]
        items.sort(key=lambda i: i.created_at, reverse=True)
        total = len(items)
        start = (page - 1) * page_size
        return items[start : start + page_size], total

    def get_update(self, update_id: str) -> ResourceUpdateRecord:
        doc = firebase_service.get_document(UPDATES_COL, update_id)
        if not doc:
            raise NotFoundError("ResourceUpdate", update_id)
        return ResourceUpdateRecord(**doc)

    def patch_update(self, update_id: str, payload: ResourceUpdatePatch, actor_uid: str) -> ResourceUpdateRecord:
        rec = self.get_update(update_id)
        if rec.approval_status == UpdateApprovalStatus.PUBLISHED:
            raise BadRequestError("Published updates cannot be edited; submit a new update instead.")
        doc = rec.model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)
        doc.update(updates)
        if payload.updated_metadata is not None:
            res = catalogue_service.get_resource(rec.resource_id, public_only=False)
            doc["metadata_changes"] = self._detect_metadata_changes(res.model_dump(mode="json"), payload.updated_metadata)
        if payload.associated_file_ids is not None:
            doc["file_changes"] = self._detect_file_changes(rec.resource_id, payload.associated_file_ids)
        doc["updated_at"] = _now_iso()
        firebase_service.set_document(UPDATES_COL, update_id, doc)
        self._audit(actor_uid, "resource_update_edited", update_id, {"fields": list(updates.keys())})
        return ResourceUpdateRecord(**doc)

    def delete_update(self, update_id: str, actor_uid: str) -> Dict[str, Any]:
        rec = self.get_update(update_id)
        if rec.approval_status == UpdateApprovalStatus.PUBLISHED:
            raise BadRequestError("Published updates cannot be deleted.")
        firebase_service.delete_document(UPDATES_COL, update_id)
        self._audit(actor_uid, "resource_update_deleted", update_id, {"resource_id": rec.resource_id})
        return {"deleted": True, "update_id": update_id}

    # ------------------------------------------------------------------
    # Verification, Approval, Rejection, Correction
    # ------------------------------------------------------------------
    def verify_update(self, update_id: str, actor_uid: str) -> ResourceUpdateRecord:
        rec = self.get_update(update_id)
        res = catalogue_service.get_resource(rec.resource_id, public_only=False)
        errors: List[str] = []
        file_checks: List[Dict[str, Any]] = []

        for fid in rec.associated_file_ids:
            try:
                frec = file_storage_service.get_file(fid)
                chk = download_verification_service.check_file_availability(fid, actor_uid=actor_uid)
                if chk.availability_status in (
                    AvailabilityCheckStatus.MISSING,
                    AvailabilityCheckStatus.QUARANTINED,
                    AvailabilityCheckStatus.VERIFICATION_FAILED,
                ):
                    errors.append(f"File {fid} failed availability check ({chk.availability_status.value}).")
                if frec.validation_status == FileValidationStatus.INVALID:
                    errors.append(f"File {fid} failed format validation.")
                file_checks.append(
                    {
                        "file_id": fid,
                        "availability": chk.availability_status.value,
                        "checksum_status": chk.checksum_status.value,
                        "validation_status": frec.validation_status.value,
                        "gis_metadata": frec.gis_metadata,
                    }
                )
            except Exception as exc:
                errors.append(f"File {fid} could not be verified: {exc}")

        now = _now_iso()
        doc = rec.model_dump(mode="json")
        doc["verification_status"] = (
            UpdateVerificationStatus.VERIFICATION_PASSED.value
            if not errors
            else UpdateVerificationStatus.VERIFICATION_FAILED.value
        )
        doc["verification_details"] = {
            "resource_title": res.title,
            "file_checks": file_checks,
            "errors": errors,
            "verified_at": now,
        }
        doc["reviewed_by"] = actor_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now
        firebase_service.set_document(UPDATES_COL, update_id, doc)

        self._notify(
            "verification_completed" if not errors else "verification_failed",
            update_id,
            rec.resource_id,
            f"Verification {'Passed' if not errors else 'Failed'}: {res.title}",
            "; ".join(errors) if errors else "Resource and file checks passed.",
        )
        self._audit(actor_uid, "resource_update_verified", update_id, {"passed": not errors, "errors": errors})
        return ResourceUpdateRecord(**doc)

    def approve_update(
        self, update_id: str, payload: UpdateDecisionPayload, actor_uid: str
    ) -> ResourceUpdateRecord:
        rec = self.get_update(update_id)
        cfg = self.get_settings()
        if cfg.manual_verification_required and rec.verification_status != UpdateVerificationStatus.VERIFICATION_PASSED:
            raise BadRequestError("Update must pass verification before approval.")

        res = catalogue_service.get_resource(rec.resource_id, public_only=False)
        now = _now_iso()

        # Apply metadata updates to catalogue resource
        meta_payload = {k: v.get("new") for k, v in rec.metadata_changes.items()}
        meta_payload["version"] = rec.new_version
        meta_payload["update_description"] = rec.update_description
        if payload.publish_immediately:
            meta_payload["resource_status"] = ResourceStatus.PUBLISHED.value
        valid_fields = set(CatalogueResourceUpdate.model_fields.keys())
        filtered_meta = {k: v for k, v in meta_payload.items() if k in valid_fields}
        updated_res = catalogue_service.update_resource(
            rec.resource_id, CatalogueResourceUpdate(**filtered_meta), actor_uid=actor_uid
        )

        # Link and verify associated files
        file_names: List[str] = []
        file_formats: List[str] = []
        file_sizes: Dict[str, int] = {}
        checksums: Dict[str, str] = {}
        for fid in rec.associated_file_ids:
            frec = file_storage_service.link_file_to_resource(fid, rec.resource_id, actor_uid=actor_uid)
            file_storage_service.verify_file(fid, "verified", None, actor_uid)
            file_names.append(frec.original_filename)
            file_formats.append(frec.detected_format)
            file_sizes[fid] = frec.file_size_bytes
            checksums[fid] = frec.checksum_sha256

        # Record immutable version snapshot
        ver_id = f"rver_{uuid4().hex[:12]}"
        ver_rec = ResourceVersionRecord(
            version_id=ver_id,
            resource_id=rec.resource_id,
            version_number=rec.new_version,
            version_description=rec.update_description,
            previous_version_id=rec.previous_version_id,
            file_ids=rec.associated_file_ids,
            file_names=file_names,
            file_formats=file_formats,
            file_sizes=file_sizes,
            checksum_information=checksums,
            metadata_snapshot=updated_res.model_dump(mode="json"),
            verification_status="verified",
            publication_status="published" if payload.publish_immediately else "approved",
            created_by=actor_uid,
            created_at=now,
        )
        firebase_service.set_document(VERSIONS_COL, ver_id, ver_rec.model_dump(mode="json"))

        # Record granular field change logs
        for field_name, diff in rec.metadata_changes.items():
            cid = f"chg_{uuid4().hex[:10]}"
            chg = ResourceChangeLogRecord(
                change_id=cid,
                resource_id=rec.resource_id,
                update_id=update_id,
                field_name=field_name,
                previous_value=diff.get("previous"),
                new_value=diff.get("new"),
                changed_by=actor_uid,
                changed_at=now,
            )
            firebase_service.set_document(CHANGES_COL, cid, chg.model_dump(mode="json"))

        doc = rec.model_dump(mode="json")
        doc["new_version_id"] = ver_id
        doc["approval_status"] = (
            UpdateApprovalStatus.PUBLISHED.value if payload.publish_immediately else UpdateApprovalStatus.APPROVED.value
        )
        doc["approved_by"] = actor_uid
        doc["approved_at"] = now
        if payload.publish_immediately:
            doc["published_at"] = now
        if payload.notes:
            doc["internal_remarks"] = payload.notes
        doc["updated_at"] = now
        firebase_service.set_document(UPDATES_COL, update_id, doc)

        self._notify(
            "version_published" if payload.publish_immediately else "update_approved",
            update_id,
            rec.resource_id,
            f"Version {rec.new_version} Published: {res.title}",
            rec.update_description,
        )
        self._audit(actor_uid, "resource_update_approved", update_id, {"version_id": ver_id, "published": payload.publish_immediately})
        return ResourceUpdateRecord(**doc)

    def reject_update(self, update_id: str, payload: UpdateDecisionPayload, actor_uid: str) -> ResourceUpdateRecord:
        rec = self.get_update(update_id)
        now = _now_iso()
        doc = rec.model_dump(mode="json")
        doc["approval_status"] = UpdateApprovalStatus.REJECTED.value
        doc["rejection_reason"] = payload.notes or "Rejected during administrative review."
        doc["reviewed_by"] = actor_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now
        firebase_service.set_document(UPDATES_COL, update_id, doc)
        self._notify("update_rejected", update_id, rec.resource_id, f"Update Rejected: {rec.resource_title}", doc["rejection_reason"])
        self._audit(actor_uid, "resource_update_rejected", update_id, {"reason": doc["rejection_reason"]})
        return ResourceUpdateRecord(**doc)

    def request_correction(self, update_id: str, payload: UpdateDecisionPayload, actor_uid: str) -> ResourceUpdateRecord:
        rec = self.get_update(update_id)
        now = _now_iso()
        doc = rec.model_dump(mode="json")
        doc["verification_status"] = UpdateVerificationStatus.REQUIRES_CORRECTION.value
        doc["correction_notes"] = payload.notes or "Please review and resubmit with corrected metadata/files."
        doc["reviewed_by"] = actor_uid
        doc["reviewed_at"] = now
        doc["updated_at"] = now
        firebase_service.set_document(UPDATES_COL, update_id, doc)
        self._notify("correction_requested", update_id, rec.resource_id, f"Correction Requested: {rec.resource_title}", doc["correction_notes"])
        self._audit(actor_uid, "resource_update_correction_requested", update_id, {"notes": doc["correction_notes"]})
        return ResourceUpdateRecord(**doc)

    # ------------------------------------------------------------------
    # Version History, Restoration & Public Published Version Info
    # ------------------------------------------------------------------
    def list_versions(self, resource_id: Optional[str] = None) -> List[ResourceVersionRecord]:
        docs = [d for d in firebase_service.list_documents(VERSIONS_COL) if d.get("version_number")]
        if resource_id:
            docs = [d for d in docs if d.get("resource_id") == resource_id]
        items: List[ResourceVersionRecord] = []
        for d in docs:
            norm = dict(d)
            norm.setdefault("version_description", norm.get("change_summary") or "")
            norm.setdefault("metadata_snapshot", {})
            norm.setdefault("created_by", norm.get("uploaded_by") or "admin")
            items.append(ResourceVersionRecord(**norm))
        items.sort(key=lambda v: v.created_at, reverse=True)
        return items

    def get_version(self, resource_id: str, version_id: str) -> ResourceVersionRecord:
        doc = firebase_service.get_document(VERSIONS_COL, version_id)
        if not doc or doc.get("resource_id") != resource_id:
            raise NotFoundError("ResourceVersion", version_id)
        return ResourceVersionRecord(**doc)

    def restore_version(self, resource_id: str, version_id: str, actor_uid: str) -> ResourceVersionRecord:
        target = self.get_version(resource_id, version_id)
        for fid in target.file_ids:
            chk = download_verification_service.check_file_availability(fid, actor_uid=actor_uid)
            if chk.availability_status in (AvailabilityCheckStatus.MISSING, AvailabilityCheckStatus.QUARANTINED):
                raise BadRequestError(f"Cannot restore version '{target.version_number}': file '{fid}' is {chk.availability_status.value}.")

        now = _now_iso()
        snap = dict(target.metadata_snapshot)
        valid_fields = set(CatalogueResourceUpdate.model_fields.keys())
        restored_fields = {k: v for k, v in snap.items() if k in valid_fields and v is not None}
        restored_fields["version"] = f"{target.version_number}-restored"
        restored_fields["update_description"] = f"Restored from version {target.version_number}"
        catalogue_service.update_resource(resource_id, CatalogueResourceUpdate(**restored_fields), actor_uid=actor_uid)

        new_ver_id = f"rver_{uuid4().hex[:12]}"
        new_ver = ResourceVersionRecord(
            version_id=new_ver_id,
            resource_id=resource_id,
            version_number=f"{target.version_number}-restored",
            version_description=f"Restored from version {target.version_number} ({version_id})",
            previous_version_id=version_id,
            file_ids=target.file_ids,
            file_names=target.file_names,
            file_formats=target.file_formats,
            file_sizes=target.file_sizes,
            checksum_information=target.checksum_information,
            metadata_snapshot=snap,
            verification_status="verified",
            publication_status="published",
            created_by=actor_uid,
            created_at=now,
        )
        firebase_service.set_document(VERSIONS_COL, new_ver_id, new_ver.model_dump(mode="json"))
        self._audit(actor_uid, "resource_version_restored", version_id, {"resource_id": resource_id, "new_version_id": new_ver_id})
        return new_ver

    def list_changes(self, resource_id: str) -> List[ResourceChangeLogRecord]:
        docs = [ResourceChangeLogRecord(**d) for d in firebase_service.list_documents(CHANGES_COL) if d.get("resource_id") == resource_id]
        docs.sort(key=lambda c: c.changed_at, reverse=True)
        return docs

    def get_public_published_version(self, resource_id: str) -> Dict[str, Any]:
        res = catalogue_service.get_resource(resource_id, public_only=True)
        versions = [v for v in self.list_versions(resource_id) if v.publication_status == "published"]
        latest = versions[0] if versions else None
        return {
            "resource_id": res.id,
            "current_version": latest.version_number if latest else (res.version or "1.0"),
            "published_at": latest.created_at if latest else res.updated_at,
            "version_description": latest.version_description if latest else None,
            "file_formats": latest.file_formats if latest else [res.file_format.value],
        }


resource_update_service = ResourceUpdateService()
