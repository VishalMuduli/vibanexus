from typing import Any, Dict, List, Optional
import re
from app.core.exceptions import NotFoundError
from app.models.category import ResourceCategoryItem
from app.services.firebase_service import firebase_service
from app.services.security_perf_service import security_perf_service

COLLECTION = "resource_categories"

DEFAULT_CATEGORIES = [
    {
        "category_id": "kml_kmz",
        "category_name": "KML / KMZ Files",
        "slug": "kml-kmz",
        "description": "Keyhole Markup Language vector overlays, placemarks, and spatial packages.",
        "parent_category": None,
        "icon": "MapPin",
        "is_active": True,
        "display_order": 1,
    },
    {
        "category_id": "shapefiles",
        "category_name": "Shapefiles",
        "slug": "shapefiles",
        "description": "ESRI Shapefile vector datasets (.shp, .shx, .dbf, .prj) for GIS workflows.",
        "parent_category": None,
        "icon": "Database",
        "is_active": True,
        "display_order": 2,
    },
    {
        "category_id": "geojson",
        "category_name": "GeoJSON",
        "slug": "geojson",
        "description": "Web-ready GeoJSON feature collections and spatial geometry layers.",
        "parent_category": None,
        "icon": "FileCode",
        "is_active": True,
        "display_order": 3,
    },
    {
        "category_id": "geopackage",
        "category_name": "GeoPackage",
        "slug": "geopackage",
        "description": "OGC GeoPackage (.gpkg) multi-layer spatial databases.",
        "parent_category": None,
        "icon": "Package",
        "is_active": True,
        "display_order": 4,
    },
    {
        "category_id": "dem",
        "category_name": "DEM Data",
        "slug": "dem-data",
        "description": "Digital Elevation Models, terrain surfaces, and elevation rasters.",
        "parent_category": None,
        "icon": "Mountain",
        "is_active": True,
        "display_order": 5,
    },
    {
        "category_id": "geotiff_raster",
        "category_name": "GeoTIFF / Raster Data",
        "slug": "geotiff-raster",
        "description": "Georeferenced raster imagery, GeoTIFFs, and satellite products.",
        "parent_category": None,
        "icon": "Satellite",
        "is_active": True,
        "display_order": 6,
    },
    {
        "category_id": "pdf_maps",
        "category_name": "PDF Maps",
        "slug": "pdf-maps",
        "description": "High-resolution geospatial PDF maps and printable cartographic layouts.",
        "parent_category": None,
        "icon": "FileText",
        "is_active": True,
        "display_order": 7,
    },
    {
        "category_id": "image_maps",
        "category_name": "PNG / JPG Maps",
        "slug": "image-maps",
        "description": "Raster map graphics, thematic visuals, and cartographic exports.",
        "parent_category": None,
        "icon": "Image",
        "is_active": True,
        "display_order": 8,
    },
    {
        "category_id": "cad_dxf",
        "category_name": "CAD / DXF Files",
        "slug": "cad-dxf",
        "description": "CAD drawings and DXF spatial engineering vector files.",
        "parent_category": None,
        "icon": "Compass",
        "is_active": True,
        "display_order": 9,
    },
    {
        "category_id": "coordinate_data",
        "category_name": "Coordinate Data",
        "slug": "coordinate-data",
        "description": "CSV, Excel, and structured spatial coordinate tables and waypoints.",
        "parent_category": None,
        "icon": "Table",
        "is_active": True,
        "display_order": 10,
    },
    {
        "category_id": "gis_reference",
        "category_name": "GIS Reference Files",
        "slug": "gis-reference",
        "description": "Projection definitions, style templates, and GIS reference documentation.",
        "parent_category": None,
        "icon": "BookOpen",
        "is_active": True,
        "display_order": 11,
    },
    {
        "category_id": "other",
        "category_name": "Other Spatial Data",
        "slug": "other-spatial-data",
        "description": "Additional privately curated spatial datasets and geospatial packages.",
        "parent_category": None,
        "icon": "Layers",
        "is_active": True,
        "display_order": 12,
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
        cache_key = f"categories:list:{active_only}"
        cached = security_perf_service.cache_get(cache_key)
        if cached is not None:
            return cached
        self.seed_defaults_if_empty()
        docs = firebase_service.list_documents(COLLECTION)
        items = [ResourceCategoryItem(**d) for d in docs]
        if active_only:
            items = [c for c in items if c.is_active]
        items = sorted(items, key=lambda c: c.display_order)
        security_perf_service.cache_set(cache_key, items, ttl_seconds=60)
        return items

    def get_category(self, category_id: str) -> ResourceCategoryItem:
        self.seed_defaults_if_empty()
        doc = firebase_service.get_document(COLLECTION, category_id)
        if not doc:
            raise NotFoundError("ResourceCategory", category_id)
        return ResourceCategoryItem(**doc)

    def create_category(self, payload: Dict[str, Any]) -> ResourceCategoryItem:
        self.seed_defaults_if_empty()
        name = str(payload.get("category_name") or "").strip()
        slug = str(payload.get("slug") or re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-"))
        cat_id = str(payload.get("category_id") or slug.replace("-", "_"))
        existing = firebase_service.list_documents(COLLECTION)
        item = ResourceCategoryItem(
            category_id=cat_id,
            category_name=name,
            slug=slug,
            description=str(payload.get("description") or "").strip(),
            icon=str(payload.get("icon") or "layers"),
            parent_category=payload.get("parent_category") or None,
            display_order=int(payload.get("display_order") or (len(existing) + 1)),
            is_active=bool(payload.get("is_active", True)),
        )
        firebase_service.set_document(COLLECTION, cat_id, item.model_dump(mode="json"))
        security_perf_service.cache_invalidate_prefix("categories:")
        return item

    def update_category(self, category_id: str, updates: Dict[str, Any]) -> ResourceCategoryItem:
        current = self.get_category(category_id).model_dump(mode="json")
        for field in ("category_name", "slug", "description", "parent_category", "display_order", "is_active"):
            if field in updates and updates[field] is not None:
                current[field] = updates[field]
        updated = ResourceCategoryItem(**current)
        firebase_service.set_document(COLLECTION, category_id, updated.model_dump(mode="json"))
        security_perf_service.cache_invalidate_prefix("categories:")
        return updated


category_service = CategoryService()
