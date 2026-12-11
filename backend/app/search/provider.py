from abc import ABC, abstractmethod
from typing import Dict, List, Optional, Tuple
from app.models.resource import (
    CatalogueResource,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    VerificationStatus,
)
from app.services.firebase_service import firebase_service


class BaseSearchProvider(ABC):
    provider_name: str = "base"

    @abstractmethod
    def index_resource(self, resource: CatalogueResource) -> None:
        raise NotImplementedError

    @abstractmethod
    def remove_resource(self, resource_id: str) -> None:
        raise NotImplementedError

    @abstractmethod
    def search(
        self,
        q: Optional[str] = None,
        category: Optional[ResourceCategory] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        department: Optional[str] = None,
        source_id: Optional[str] = None,
        file_format: Optional[ResourceFormat] = None,
        licence: Optional[str] = None,
        publication_year: Optional[str] = None,
        sort_by: str = "relevance",
        page_size: int = 20,
        cursor: Optional[str] = None,
    ) -> Tuple[List[CatalogueResource], int, Optional[str]]:
        raise NotImplementedError


def _score_resource(res: CatalogueResource, tokens: List[str]) -> int:
    if not tokens:
        return 1
    score = 0
    title_l = res.title.lower()
    desc_l = res.description.lower()
    tags_l = " ".join(res.tags).lower()
    loc_l = " ".join(
        filter(None, [res.state, res.district, res.state_or_region, res.geographic_coverage, res.map_sheet_number, res.epsg_code, res.crs])
    ).lower()

    for tok in tokens:
        if tok in title_l:
            score += 10
        if tok in tags_l:
            score += 6
        if tok in loc_l:
            score += 5
        if tok in res.source_agency.lower():
            score += 4
        if tok in desc_l:
            score += 2
    return score


class FirestoreIndexedSearchProvider(BaseSearchProvider):
    """
    Default zero-cost search provider backed by Firestore-indexed public resources.
    Only indexes and returns published + verified resources.
    """

    provider_name = "firestore_indexed"

    def index_resource(self, resource: CatalogueResource) -> None:
        # Firestore documents are already stored in the `resources` collection.
        return

    def remove_resource(self, resource_id: str) -> None:
        return

    def search(
        self,
        q: Optional[str] = None,
        category: Optional[ResourceCategory] = None,
        state: Optional[str] = None,
        district: Optional[str] = None,
        department: Optional[str] = None,
        source_id: Optional[str] = None,
        file_format: Optional[ResourceFormat] = None,
        licence: Optional[str] = None,
        publication_year: Optional[str] = None,
        sort_by: str = "relevance",
        page_size: int = 20,
        cursor: Optional[str] = None,
    ) -> Tuple[List[CatalogueResource], int, Optional[str]]:
        docs = firebase_service.list_documents("resources")
        public_items = [
            CatalogueResource(**d)
            for d in docs
            if d.get("resource_status") == ResourceStatus.PUBLISHED.value
            and d.get("verification_status") == VerificationStatus.VERIFIED.value
        ]

        tokens = [t for t in (q or "").strip().lower().split() if t]
        if tokens:
            scored: List[Tuple[int, CatalogueResource]] = []
            for item in public_items:
                sc = _score_resource(item, tokens)
                if sc > 0:
                    scored.append((sc, item))
            scored.sort(key=lambda pair: pair[0], reverse=True)
            filtered = [pair[1] for pair in scored]
        else:
            filtered = public_items

        if category:
            filtered = [r for r in filtered if r.category == category]
        if state:
            st = state.strip().lower()
            filtered = [
                r
                for r in filtered
                if (r.state and st in r.state.lower())
                or (r.state_or_region and st in r.state_or_region.lower())
            ]
        if district:
            dist = district.strip().lower()
            filtered = [
                r
                for r in filtered
                if (r.district and dist in r.district.lower())
                or (r.state_or_region and dist in r.state_or_region.lower())
            ]
        if department:
            dept = department.strip().lower()
            filtered = [
                r
                for r in filtered
                if dept in r.source_agency.lower()
                or (r.department and dept in r.department.lower())
            ]
        if source_id:
            filtered = [r for r in filtered if r.source_id == source_id]
        if file_format:
            filtered = [
                r
                for r in filtered
                if r.file_format == file_format or file_format in r.available_formats
            ]
        if licence:
            lic = licence.strip().lower()
            if lic == "open":
                filtered = [r for r in filtered if "open" in r.licence.lower() or "godl" in r.licence.lower()]
            elif lic == "commercial":
                filtered = [r for r in filtered if r.commercial_use_allowed is True]
            elif lic == "attribution":
                filtered = [r for r in filtered if r.attribution_required]
            elif lic == "unverified":
                filtered = [r for r in filtered if "not verified" in r.licence.lower()]
            else:
                filtered = [r for r in filtered if lic in r.licence.lower()]
        if publication_year:
            yr = publication_year.strip()
            filtered = [r for r in filtered if r.publication_date and yr in r.publication_date]

        if sort_by == "title":
            filtered.sort(key=lambda r: r.title.lower())
        elif sort_by == "newest" or (sort_by == "relevance" and not tokens):
            filtered.sort(key=lambda r: r.updated_at, reverse=True)

        offset = int(cursor) if cursor and cursor.isdigit() else 0
        total = len(filtered)
        page_items = filtered[offset : offset + page_size]
        next_cursor = str(offset + page_size) if offset + page_size < total else None
        return page_items, total, next_cursor
