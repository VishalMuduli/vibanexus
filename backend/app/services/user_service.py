from datetime import datetime, timezone
from typing import Any, Dict, List
from uuid import uuid4
from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, NotFoundError
from app.core.logging import logger
from app.models.user import (
    RoleAuditLog,
    SavedResource,
    UserProfile,
    UserProfileUpdate,
    UserRole,
)
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import fb_auth, firebase_service
from app.services.security_perf_service import security_perf_service

USERS_COLLECTION = "users"
SAVED_COLLECTION = "saved_resources"
AUDIT_COLLECTION = "role_audit_logs"


class UserService:
    def get_or_create_profile(self, auth_user: Dict[str, Any]) -> UserProfile:
        uid = auth_user["uid"]
        existing = firebase_service.get_document(USERS_COLLECTION, uid)
        now = datetime.now(timezone.utc).isoformat()
        verified = bool(auth_user.get("email_verified", False))
        provider = (auth_user.get("firebase") or {}).get("sign_in_provider", "password")

        if existing:
            existing["last_login"] = now
            existing["email_verified"] = verified
            existing["auth_provider"] = provider
            if (
                auth_user.get("role") == UserRole.SUPER_ADMIN.value
                and existing.get("role") != UserRole.SUPER_ADMIN.value
            ):
                existing["role"] = UserRole.SUPER_ADMIN.value
                existing["updated_at"] = now
            firebase_service.set_document(USERS_COLLECTION, uid, existing)
            return UserProfile(**existing)

        role_str = auth_user.get("role", UserRole.PUBLIC_USER.value)
        if role_str not in {r.value for r in UserRole}:
            role_str = UserRole.PUBLIC_USER.value

        profile = UserProfile(
            uid=uid,
            full_name=auth_user.get("name", ""),
            email=auth_user.get("email", ""),
            profile_image=auth_user.get("picture"),
            auth_provider=provider,
            role=UserRole(role_str),
            account_status="active",
            email_verified=verified,
            created_at=now,
            updated_at=now,
            last_login=now,
        )
        firebase_service.set_document(USERS_COLLECTION, uid, profile.model_dump(mode="json"))
        firebase_service.set_document(
            "user_notifications",
            f"ntf_{uuid4().hex[:10]}",
            {
                "notification_id": f"ntf_{uuid4().hex[:10]}",
                "user_id": uid,
                "message": "Welcome to ViBa Nexus! Registration successful. Complete KYC verification to activate your 14-day Free Trial.",
                "created_at": now,
            },
        )
        return profile

    def update_profile(self, auth_user: Dict[str, Any], payload: UserProfileUpdate) -> UserProfile:
        uid = auth_user["uid"]
        prev_profile = self.get_or_create_profile(auth_user).model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)
        # Never allow users to overwrite protected fields
        for protected in ("uid", "role", "account_status", "email_verified", "created_at", "kyc_status"):
            updates.pop(protected, None)
        if not updates:
            return UserProfile(**prev_profile)

        now = datetime.now(timezone.utc).isoformat()
        updates["updated_at"] = now
        firebase_service.update_document(USERS_COLLECTION, uid, updates)
        security_perf_service.cache_invalidate_prefix(f"user_doc:{uid}")

        # Sync non-sensitive full_name to unapproved KYC draft if present
        if updates.get("full_name"):
            kyc_doc = firebase_service.get_document("user_kyc_profiles", uid)
            if kyc_doc and kyc_doc.get("status") != "approved":
                firebase_service.update_document(
                    "user_kyc_profiles",
                    uid,
                    {"full_name": updates["full_name"], "updated_at": now},
                )

        # Record immutable profile change history without sensitive identity values
        changed_fields = sorted(k for k in updates if k != "updated_at")
        prev_summary = {k: prev_profile.get(k) for k in changed_fields}
        new_summary = {k: updates.get(k) for k in changed_fields}
        act_id = f"act_{uuid4().hex[:12]}"
        firebase_service.set_document(
            "admin_activity_history",
            act_id,
            {
                "activity_id": act_id,
                "actor_uid": uid,
                "actor_role": str(prev_profile.get("role") or "public_user"),
                "action": "customer_profile_updated",
                "module": "User Profile",
                "customer_id": uid,
                "affected_record": "user_profile",
                "previous_value": str(prev_summary),
                "updated_value": str(new_summary),
                "reason": "Customer updated profile fields",
                "outcome": "success",
                "timestamp": now,
            },
        )

        merged = {**prev_profile, **updates}
        return UserProfile(**merged)

    def sync_auth_users_to_firestore(self) -> int:
        if not firebase_service.is_initialized or fb_auth is None:
            return 0
        if security_perf_service.cache_get("auth_users_synced") is not None:
            return 0
        created = 0
        try:
            existing_uids = {
                str(d.get("uid") or "") for d in firebase_service.list_documents(USERS_COLLECTION)
            }
            super_emails = get_settings().super_admin_email_set
            now = datetime.now(timezone.utc).isoformat()
            for auth_u in fb_auth.list_users().iterate_all():
                if auth_u.uid in existing_uids:
                    continue
                email = (auth_u.email or "").strip().lower()
                claims = auth_u.custom_claims or {}
                role_str = str(claims.get("role") or UserRole.PUBLIC_USER.value)
                if auth_u.email_verified and email and email in super_emails:
                    role_str = UserRole.SUPER_ADMIN.value
                elif role_str not in {r.value for r in UserRole}:
                    role_str = UserRole.PUBLIC_USER.value
                provider = (
                    auth_u.provider_data[0].provider_id
                    if getattr(auth_u, "provider_data", None)
                    else "password"
                )
                profile = UserProfile(
                    uid=auth_u.uid,
                    full_name=auth_u.display_name or "",
                    email=auth_u.email or "",
                    profile_image=auth_u.photo_url,
                    auth_provider=provider,
                    role=UserRole(role_str),
                    account_status="disabled" if auth_u.disabled else "active",
                    email_verified=bool(auth_u.email_verified),
                    created_at=now,
                    updated_at=now,
                    last_login=now,
                )
                firebase_service.set_document(USERS_COLLECTION, auth_u.uid, profile.model_dump(mode="json"))
                created += 1
            security_perf_service.cache_set("auth_users_synced", True, ttl_seconds=60)
        except Exception as exc:
            logger.warning("Firebase Auth -> Firestore user sync skipped: %s", exc)
        return created

    def list_users(self) -> List[UserProfile]:
        self.sync_auth_users_to_firestore()
        docs = firebase_service.list_documents(USERS_COLLECTION)
        return sorted([UserProfile(**d) for d in docs], key=lambda u: u.created_at, reverse=True)

    def assign_user_role(self, target_uid: str, new_role: UserRole, actor_uid: str) -> UserProfile:
        if target_uid == actor_uid:
            raise ForbiddenError("Administrators cannot modify their own role.")

        doc = firebase_service.get_document(USERS_COLLECTION, target_uid)
        if not doc:
            raise NotFoundError("UserProfile", target_uid)

        prev_role = UserRole(doc.get("role", UserRole.PUBLIC_USER.value))
        now = datetime.now(timezone.utc).isoformat()

        doc["role"] = new_role.value
        doc["updated_at"] = now
        firebase_service.set_document(USERS_COLLECTION, target_uid, doc)
        security_perf_service.cache_invalidate_prefix(f"user_doc:{target_uid}")

        # Synchronize Firebase custom claims & revoke refresh tokens on role change
        claims = {
            "role": new_role.value,
            "admin": new_role in (UserRole.ADMIN, UserRole.SUPER_ADMIN),
            "super_admin": new_role == UserRole.SUPER_ADMIN,
        }
        firebase_service.set_custom_user_claims(target_uid, claims)
        firebase_service.revoke_refresh_tokens(target_uid)

        audit = RoleAuditLog(
            audit_id=f"aud-{uuid4().hex[:12]}",
            target_uid=target_uid,
            previous_role=prev_role,
            new_role=new_role,
            changed_by_uid=actor_uid,
            timestamp=now,
        )
        firebase_service.set_document(AUDIT_COLLECTION, audit.audit_id, audit.model_dump(mode="json"))
        try:
            security_perf_service.record_security_event(
                event_type="admin_permission_changed",
                severity="medium",
                user_id=actor_uid,
                outcome="updated",
                metadata={"target_uid": target_uid, "previous_role": prev_role.value, "new_role": new_role.value},
            )
        except Exception:
            pass
        logger.info("Role updated for uid=%s from %s to %s by %s", target_uid, prev_role.value, new_role.value, actor_uid)
        return UserProfile(**doc)

    def list_role_audit_logs(self) -> List[RoleAuditLog]:
        docs = firebase_service.list_documents(AUDIT_COLLECTION)
        return sorted([RoleAuditLog(**d) for d in docs], key=lambda a: a.timestamp, reverse=True)

    def list_saved_resources(self, uid: str) -> List[SavedResource]:
        docs = firebase_service.list_documents(SAVED_COLLECTION)
        items = [SavedResource(**d) for d in docs if d.get("user_id") == uid]
        return sorted(items, key=lambda s: s.created_at, reverse=True)

    def save_resource(self, uid: str, resource_id: str) -> SavedResource:
        catalogue_service.get_resource(resource_id)
        existing = [s for s in self.list_saved_resources(uid) if s.resource_id == resource_id]
        if existing:
            return existing[0]

        now = datetime.now(timezone.utc).isoformat()
        saved_id = f"sav-{uuid4().hex[:12]}"
        record = SavedResource(
            saved_id=saved_id,
            user_id=uid,
            resource_id=resource_id,
            created_at=now,
        )
        firebase_service.set_document(SAVED_COLLECTION, saved_id, record.model_dump(mode="json"))
        return record

    def remove_saved_resource(self, uid: str, resource_id: str) -> None:
        docs = firebase_service.list_documents(SAVED_COLLECTION)
        target = next(
            (d for d in docs if d.get("user_id") == uid and d.get("resource_id") == resource_id),
            None,
        )
        if not target:
            raise NotFoundError("SavedResource", resource_id)
        firebase_service.delete_document(SAVED_COLLECTION, target["saved_id"])


user_service = UserService()
