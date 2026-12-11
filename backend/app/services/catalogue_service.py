from datetime import datetime, timezone
from typing import List, Optional, Tuple
from uuid import uuid4
from app.core.exceptions import NotFoundError
from app.models.resource import (
    CatalogueResource,
    CatalogueResourceCreate,
    CatalogueResourceUpdate,
    ResourceCategory,
    ResourceFormat,
    VerificationStatus,
)
from app.services.firebase_service import firebase_service

COLLECTION = "resources"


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
        verification_status: Optional[VerificationStatus] = None,
        featured_only: bool = False,
        sort_by: str = "updated_at",
        sort_order: str = "desc",
        page: int = 1,
        page_size: int = 20,
    ) -> Tuple[List[CatalogueResource], int]:
        docs = firebase_service.list_documents(COLLECTION)
        items = [CatalogueResource(**d) for d in docs]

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
            items = [r for r in items if r.file_format == file_format]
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
            items = [r for r in items if dept in r.source_agency.lower()]
        if verification_status:
            items = [r for r in items if r.verification_status == verification_status]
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
        items, _ = self.list_resources(featured_only=True, page=1, page_size=limit)
        if items:
            return items
        fallback, _ = self.list_resources(
            verification_status=VerificationStatus.VERIFIED, page=1, page_size=limit
        )
        return fallback

    def get_recent_resources(self, limit: int = 6) -> List[CatalogueResource]:
        items, _ = self.list_resources(
            sort_by="created_at", sort_order="desc", page=1, page_size=limit
        )
        return items

    def get_resource(self, resource_id: str) -> CatalogueResource:
        doc = firebase_service.get_document(COLLECTION, resource_id)
        if not doc:
            raise NotFoundError("CatalogueResource", resource_id)
        return CatalogueResource(**doc)

    def create_resource(self, payload: CatalogueResourceCreate) -> CatalogueResource:
        now = datetime.now(timezone.utc).isoformat()
        resource_id = f"res-{uuid4().hex[:12]}"
        record = {
            "id": resource_id,
            **payload.model_dump(mode="json"),
            "verification_status": VerificationStatus.UNVERIFIED.value,
            "last_verified_at": None,
            "created_at": now,
            "updated_at": now,
        }
        firebase_service.set_document(COLLECTION, resource_id, record)
        return CatalogueResource(**record)

    def update_resource(self, resource_id: str, payload: CatalogueResourceUpdate) -> CatalogueResource:
        existing = self.get_resource(resource_id).model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)
        existing.update(updates)
        existing["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, resource_id, existing)
        return CatalogueResource(**existing)

    def delete_resource(self, resource_id: str) -> None:
        if not firebase_service.delete_document(COLLECTION, resource_id):
            raise NotFoundError("CatalogueResource", resource_id)


catalogue_service = CatalogueService()
