from datetime import datetime, timezone
from typing import Any, Dict, List
from uuid import uuid4
from app.core.exceptions import NotFoundError
from app.models.user import SavedResource, UserProfile, UserProfileUpdate, UserRole
from app.services.catalogue_service import catalogue_service
from app.services.firebase_service import firebase_service

USERS_COLLECTION = "users"
SAVED_COLLECTION = "saved_resources"


class UserService:
    def get_or_create_profile(self, auth_user: Dict[str, Any]) -> UserProfile:
        uid = auth_user["uid"]
        existing = firebase_service.get_document(USERS_COLLECTION, uid)
        now = datetime.now(timezone.utc).isoformat()
        if existing:
            existing["last_login"] = now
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
            role=UserRole(role_str),
            account_status="active",
            created_at=now,
            updated_at=now,
            last_login=now,
        )
        firebase_service.set_document(USERS_COLLECTION, uid, profile.model_dump(mode="json"))
        return profile

    def update_profile(self, auth_user: Dict[str, Any], payload: UserProfileUpdate) -> UserProfile:
        profile = self.get_or_create_profile(auth_user).model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)
        # Never allow users to overwrite role or account_status
        updates.pop("role", None)
        updates.pop("account_status", None)
        profile.update(updates)
        profile["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(USERS_COLLECTION, auth_user["uid"], profile)
        return UserProfile(**profile)

    def list_saved_resources(self, uid: str) -> List[SavedResource]:
        docs = firebase_service.list_documents(SAVED_COLLECTION)
        items = [SavedResource(**d) for d in docs if d.get("user_id") == uid]
        return sorted(items, key=lambda s: s.created_at, reverse=True)

    def save_resource(self, uid: str, resource_id: str) -> SavedResource:
        # Ensure target resource exists
        catalogue_service.get_resource(resource_id)

        existing = [
            s for s in self.list_saved_resources(uid) if s.resource_id == resource_id
        ]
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
