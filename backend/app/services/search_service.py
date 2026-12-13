from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4
from app.core.logging import logger
from app.models.resource import (
    CatalogueResource,
    ResourceCategory,
    ResourceFormat,
    ResourceStatus,
    VerificationStatus,
)
from app.search.provider import BaseSearchProvider, FirestoreIndexedSearchProvider
from app.services.firebase_service import firebase_service

SEARCH_HISTORY_COLLECTION = "search_history"
SEARCH_EVENTS_COLLECTION = "search_analytics_events"


class SearchService:
    def __init__(self, provider: Optional[BaseSearchProvider] = None) -> None:
        self._provider: BaseSearchProvider = provider or FirestoreIndexedSearchProvider()

    @property
    def provider_name(self) -> str:
        return self._provider.provider_name

    def sync_resource(self, resource: CatalogueResource) -> None:
        try:
            if (
                resource.resource_status == ResourceStatus.PUBLISHED
                and resource.verification_status == VerificationStatus.VERIFIED
            ):
                self._provider.index_resource(resource)
            else:
                self._provider.remove_resource(resource.id)
        except Exception as exc:
            logger.warning("Search index sync failed for %s: %s", resource.id, exc)

    def execute_search(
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
        record_analytics: bool = True,
    ) -> Tuple[List[CatalogueResource], int, Optional[str]]:
        items, total, next_cursor = self._provider.search(
            q=q,
            category=category,
            state=state,
            district=district,
            department=department,
            source_id=source_id,
            file_format=file_format,
            licence=licence,
            publication_year=publication_year,
            sort_by=sort_by,
            page_size=page_size,
            cursor=cursor,
        )

        if record_analytics and (q or category or state or file_format):
            self._record_event(
                query=q or "",
                category=category.value if category else None,
                state=state,
                file_format=file_format.value if file_format else None,
                result_count=total,
            )

        return items, total, next_cursor

    def get_suggestions(self, prefix: str, limit: int = 8) -> List[str]:
        needle = prefix.strip().lower()
        if len(needle) < 2:
            return []

        suggestions: List[str] = []
        docs = firebase_service.list_documents("resources")
        for d in docs:
            if (
                d.get("resource_status") == ResourceStatus.PUBLISHED.value
                and d.get("verification_status") == VerificationStatus.VERIFIED.value
            ):
                title = d.get("title", "")
                if needle in title.lower() and title not in suggestions:
                    suggestions.append(title)
                for field in (d.get("state"), d.get("district")):
                    if field and needle in field.lower() and field not in suggestions:
                        suggestions.append(field)

        common_terms = [
            "KML Vector Layer",
            "Shapefile Dataset",
            "GeoJSON Boundaries",
            "GeoPackage Spatial DB",
            "DEM Elevation Raster",
            "GeoTIFF Orthophoto",
            "PDF Cartographic Map",
            "CAD DXF Survey Plan",
            "Coordinate Waypoints",
            "GIS Reference Guide",
        ]
        for term in common_terms:
            if needle in term.lower() and term not in suggestions:
                suggestions.append(term)

        return suggestions[:limit]

    def save_user_history(
        self,
        uid: str,
        search_query: str,
        category: Optional[str] = None,
        filters: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        search_id = f"sch-{uuid4().hex[:12]}"
        record = {
            "search_id": search_id,
            "user_id": uid,
            "search_query": search_query.strip(),
            "category": category,
            "filters": filters or {},
            "searched_at": now,
        }
        firebase_service.set_document(SEARCH_HISTORY_COLLECTION, search_id, record)
        return record

    def list_user_history(self, uid: str, limit: int = 15) -> List[Dict[str, Any]]:
        docs = firebase_service.list_documents(SEARCH_HISTORY_COLLECTION)
        items = [d for d in docs if d.get("user_id") == uid]
        items.sort(key=lambda x: x.get("searched_at", ""), reverse=True)
        return items[:limit]

    def clear_user_history(self, uid: str) -> int:
        docs = firebase_service.list_documents(SEARCH_HISTORY_COLLECTION)
        removed = 0
        for d in docs:
            if d.get("user_id") == uid and firebase_service.delete_document(
                SEARCH_HISTORY_COLLECTION, d["search_id"]
            ):
                removed += 1
        return removed

    def _record_event(
        self,
        query: str,
        category: Optional[str],
        state: Optional[str],
        file_format: Optional[str],
        result_count: int,
    ) -> None:
        event_id = f"sev-{uuid4().hex[:12]}"
        firebase_service.set_document(
            SEARCH_EVENTS_COLLECTION,
            event_id,
            {
                "event_id": event_id,
                "query": query.lower(),
                "category": category,
                "state": state,
                "file_format": file_format,
                "result_count": result_count,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        )

    def get_analytics(self) -> Dict[str, Any]:
        events = firebase_service.list_documents(SEARCH_EVENTS_COLLECTION)
        queries = Counter(e["query"] for e in events if e.get("query"))
        categories = Counter(e["category"] for e in events if e.get("category"))
        formats = Counter(e["file_format"] for e in events if e.get("file_format"))
        states = Counter(e["state"] for e in events if e.get("state"))
        zero_results = [e["query"] for e in events if e.get("result_count", 0) == 0 and e.get("query")]

        return {
            "total_search_requests": len(events),
            "most_searched_categories": dict(categories.most_common(10)),
            "popular_search_terms": dict(queries.most_common(10)),
            "most_requested_formats": dict(formats.most_common(10)),
            "popular_locations": dict(states.most_common(10)),
            "zero_result_queries": list(dict.fromkeys(zero_results))[:10],
        }


search_service = SearchService()
