import re
from datetime import datetime, timezone
from typing import List, Optional, Tuple
from uuid import uuid4
from app.core.exceptions import ForbiddenError, NotFoundError
from app.models.resource import (
    CatalogueResource,
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    ResourceUpdateRecord,
    VerificationStatus,
)
from app.services.firebase_service import firebase_service
from app.services.security_perf_service import security_perf_service

COLLECTION = "resources"
UPDATES_COLLECTION = "resource_updates"


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:80] or "resource"


class CatalogueService:
    def list_resources(
        self,
        q: Optional[str] = None,
        category: Optional[ResourceCategory] = None,
        source_id: Optional[str] = None,
        file_format: Optional[ResourceFormat] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        department: Optional[str] = None,
        licence: Optional[str] = None,
        publication_year: Optional[str] = None,
        verification_status: Optional[VerificationStatus] = None,
        resource_status: Optional[ResourceStatus] = None,
        featured_only: bool = False,
        public_only: bool = True,
        sort_by: str = "updated_at",
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[CatalogueResource], int]:
        docs = firebase_service.list_documents(COLLECTION)
        items = [CatalogueResource(**d) for d in docs]

        if public_only:
            items = [
                r
                for r in items
                if r.resource_status == ResourceStatus.PUBLISHED
                and r.verification_status == VerificationStatus.VERIFIED
            ]

        if q:
            needle = q.strip().lower()
            items = [
                r
                for r in items
                if needle in r.title.lower()
                or needle in r.description.lower()
                or needle in r.source_agency.lower()
                or any(needle in t.lower() for t in r.tags)
                or (r.state_or_region and needle in r.state_or_region.lower())
                or (r.state and needle in r.state.lower())
                or (r.district and needle in r.district.lower())
            ]

        if category:
            items = [r for r in items if r.category == category]
        if source_id:
            items = [r for r in items if r.source_id == source_id]
        if file_format:
            items = [
                r
                for r in items
                if r.file_format == file_format or file_format in r.available_formats
            ]
        if state:
            st = state.strip().lower()
            items = [
                r
                for r in items
                if (r.state and st in r.state.lower())
                or (r.state_or_region and st in r.state_or_region.lower())
            ]
        if district:
            dist = district.strip().lower()
            items = [
                r
                for r in items
                if (r.district and dist in r.district.lower())
                or (r.state_or_region and dist in r.state_or_region.lower())
            ]
        if department:
            dept = department.strip().lower()
            items = [
                r
                for r in items
                if dept in r.source_agency.lower()
                or (r.department and dept in r.department.lower())
            ]
        if licence:
            lic = licence.strip().lower()
            items = [r for r in items if lic in r.licence.lower()]
        if publication_year:
            yr = publication_year.strip()
            items = [r for r in items if r.publication_date and yr in r.publication_date]
        if verification_status:
            items = [r for r in items if r.verification_status == verification_status]
        if resource_status:
            items = [r for r in items if r.resource_status == resource_status]
        if featured_only:
            items = [r for r in items if r.featured]

        reverse = sort_order.lower() != "asc"
        valid_sort_fields = {"title", "created_at", "updated_at", "source_agency"}
        key_field = sort_by if sort_by in valid_sort_fields else "updated_at"
        items.sort(key=lambda r: getattr(r, key_field) or "", reverse=reverse)

        total = len(items)
        start = (page - 1) * page_size
        end = start + page_size
        return items[start:end], total

    def get_featured_resources(self, limit: int = 6) -> List[CatalogueResource]:
        cache_key = f"catalogue:featured:{limit}"
        cached = security_perf_service.cache_get(cache_key)
        if cached is not None:
            return cached
        items, _ = self.list_resources(featured_only=True, public_only=True, page=1, page_size=limit)
        if not items:
            items, _ = self.list_resources(public_only=True, page=1, page_size=limit)
        security_perf_service.cache_set(cache_key, items, ttl_seconds=60)
        return items

    def get_recent_resources(self, limit: int = 6) -> List[CatalogueResource]:
        cache_key = f"catalogue:recent:{limit}"
        cached = security_perf_service.cache_get(cache_key)
        if cached is not None:
            return cached
        items, _ = self.list_resources(
            public_only=True, sort_by="created_at", sort_order="desc", page=1, page_size=limit
        )
        security_perf_service.cache_set(cache_key, items, ttl_seconds=60)
        return items

    def get_resource(self, resource_id: str, public_only: bool = False) -> CatalogueResource:
        if public_only:
            cache_key = f"catalogue:public:{resource_id}"
            cached = security_perf_service.cache_get(cache_key)
            if cached is not None:
                return cached
        doc = firebase_service.get_document(COLLECTION, resource_id)
        if not doc:
            raise NotFoundError("CatalogueResource", resource_id)
        res = CatalogueResource(**doc)
        if public_only and (
            res.resource_status != ResourceStatus.PUBLISHED
            or res.verification_status != VerificationStatus.VERIFIED
        ):
            raise NotFoundError("CatalogueResource", resource_id)
        if public_only:
            security_perf_service.cache_set(f"catalogue:public:{resource_id}", res, ttl_seconds=60)
        return res

    def create_resource(
        self, payload: CatalogueResourceCreate, actor_uid: Optional[str] = None
    ) -> CatalogueResource:
        now = datetime.now(timezone.utc).isoformat()
        resource_id = f"res-{uuid4().hex[:12]}"
        data = payload.model_dump(mode="json")
        if not data.get("slug"):
            data["slug"] = f"{_slugify(payload.title)}-{resource_id[-6:]}"
        # New resources always enter as pending verification unless verified separately
        if data.get("resource_status") == ResourceStatus.PUBLISHED.value:
            data["resource_status"] = ResourceStatus.PENDING_VERIFICATION.value

        record = {
            "id": resource_id,
            **data,
            "verification_status": VerificationStatus.PENDING.value,
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
            "created_by": actor_uid,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        security_perf_service.cache_invalidate_prefix("catalogue:")
        return CatalogueResource(**record)

    def update_resource(
        self,
        resource_id: str,
        payload: CatalogueResourceUpdate,
        actor_uid: str = "system",
    ) -> CatalogueResource:
        existing = self.get_resource(resource_id, public_only=False).model_dump(mode="json")
        prev_version = existing.get("version") or "1.0"
        updates = payload.model_dump(mode="json", exclude_unset=True)
        update_desc = updates.pop("update_description", None) or "Catalogue metadata updated."

        if (
            updates.get("resource_status") == ResourceStatus.PUBLISHED.value
            and existing.get("verification_status") != VerificationStatus.VERIFIED.value
            and updates.get("verification_status") != VerificationStatus.VERIFIED.value
        ):
            raise ForbiddenError("Only verified resources can be published.")

        updated_fields = sorted(updates.keys())
        existing.update(updates)
        now = datetime.now(timezone.utc).isoformat()
        existing["updated_at"] = now
        firebase_service.set_document(COLLECTION, resource_id, existing)
        security_perf_service.cache_invalidate_prefix("catalogue:")

        if updated_fields:
            rec = ResourceUpdateRecord(
                update_id=f"upd-{uuid4().hex[:12]}",
                resource_id=resource_id,
                previous_version=prev_version,
                current_version=existing.get("version") or prev_version,
                updated_fields=updated_fields,
                update_description=update_desc,
                updated_by=actor_uid,
                updated_at=now,
                verification_status=VerificationStatus(existing["verification_status"]),
            )
            firebase_service.set_document(UPDATES_COLLECTION, rec.update_id, rec.model_dump(mode="json"))

        return CatalogueResource(**existing)

    def manual_verify(
        self,
        resource_id: str,
        status: VerificationStatus,
        notes: str,
        actor_uid: str,
    ) -> CatalogueResource:
        existing = self.get_resource(resource_id, public_only=False).model_dump(mode="json")
        now = datetime.now(timezone.utc).isoformat()
        existing["verification_status"] = status.value
        existing["verification_method"] = "manual_admin_review"
        existing["verified_by"] = actor_uid
        existing["verification_notes"] = notes
        existing["last_verified_at"] = now
        existing["updated_at"] = now
        if status == VerificationStatus.VERIFIED and existing.get("resource_status") in (
            ResourceStatus.DRAFT.value,
            ResourceStatus.PENDING_VERIFICATION.value,
        ):
            existing["resource_status"] = ResourceStatus.VERIFIED.value
        firebase_service.set_document(COLLECTION, resource_id, existing)
        security_perf_service.cache_invalidate_prefix("catalogue:")
        return CatalogueResource(**existing)

    def publish_resource(self, resource_id: str, actor_uid: str) -> CatalogueResource:
        res = self.get_resource(resource_id, public_only=False)
        if res.verification_status != VerificationStatus.VERIFIED:
            raise ForbiddenError("Resource must be verified before publishing.")
        return self.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                resource_status=ResourceStatus.PUBLISHED,
                update_description="Published to public catalogue.",
            ),
            actor_uid=actor_uid,
        )

    def unpublish_resource(self, resource_id: str, actor_uid: str) -> CatalogueResource:
        return self.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                resource_status=ResourceStatus.DRAFT,
                update_description="Unpublished to draft.",
            ),
            actor_uid=actor_uid,
        )

    def archive_resource(self, resource_id: str, actor_uid: str) -> CatalogueResource:
        return self.update_resource(
            resource_id,
            CatalogueResourceUpdate(
                resource_status=ResourceStatus.ARCHIVED,
                update_description="Archived from active catalogue.",
            ),
            actor_uid=actor_uid,
        )

    def get_resource_updates(self, resource_id: str) -> List[ResourceUpdateRecord]:
        docs = firebase_service.list_documents(UPDATES_COLLECTION)
        items = [ResourceUpdateRecord(**d) for d in docs if d.get("resource_id") == resource_id]
        return sorted(items, key=lambda u: u.updated_at, reverse=True)

    def delete_resource(self, resource_id: str) -> None:
        if not firebase_service.delete_document(COLLECTION, resource_id):
            raise NotFoundError("CatalogueResource", resource_id)
        security_perf_service.cache_invalidate_prefix("catalogue:")


catalogue_service = CatalogueService()
