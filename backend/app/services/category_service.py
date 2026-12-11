from typing import List
from app.core.exceptions import NotFoundError
from app.models.category import ResourceCategoryItem
from app.services.firebase_service import firebase_service

COLLECTION = "resource_categories"

DEFAULT_CATEGORIES = [
    {
        "category_id": "toposheet",
        "category_name": "Toposheet Library",
        "slug": "toposheets",
        "description": "Open Series Maps (OSM) and topographic reference sheets across India.",
        "parent_category": None,
        "icon": "Map",
        "is_active": True,
        "display_order": 1,
    },
    {
        "category_id": "gis_data",
        "category_name": "GIS Data Library",
        "slug": "gis-data",
        "description": "Vector boundaries, hydrology, infrastructure, and OGC web services.",
        "parent_category": None,
        "icon": "Database",
        "is_active": True,
        "display_order": 2,
    },
    {
        "category_id": "government_document",
        "category_name": "Government Documents",
        "slug": "government-documents",
        "description": "Official geospatial reports, circulars, notifications, and guidelines.",
        "parent_category": None,
        "icon": "FileText",
        "is_active": True,
        "display_order": 3,
    },
    {
        "category_id": "satellite_data",
        "category_name": "Satellite Data",
        "slug": "satellite-data",
        "description": "Earth observation imagery, DEMs, and Land Use / Land Cover products.",
        "parent_category": None,
        "icon": "Satellite",
        "is_active": True,
        "display_order": 4,
    },
    {
        "category_id": "map_gallery",
        "category_name": "Map Gallery",
        "slug": "map-gallery",
        "description": "Curated thematic maps, atlases, and reference cartography.",
        "parent_category": None,
        "icon": "Layers",
        "is_active": True,
        "display_order": 5,
    },
]


class CategoryService:
    def seed_defaults_if_empty(self) -> None:
        existing = firebase_service.list_documents(COLLECTION)
        if existing:
            return
        for cat in DEFAULT_CATEGORIES:
            firebase_service.set_document(COLLECTION, cat["category_id"], cat)

    def list_categories(self, active_only: bool = True) -> List[ResourceCategoryItem]:
        self.seed_defaults_if_empty()
        docs = firebase_service.list_documents(COLLECTION)
        items = [ResourceCategoryItem(**d) for d in docs]
        if active_only:
            items = [c for c in items if c.is_active]
        return sorted(items, key=lambda c: c.display_order)

    def get_category(self, category_id: str) -> ResourceCategoryItem:
        self.seed_defaults_if_empty()
        doc = firebase_service.get_document(COLLECTION, category_id)
        if not doc:
            raise NotFoundError("ResourceCategory", category_id)
        return ResourceCategoryItem(**doc)


category_service = CategoryService()
