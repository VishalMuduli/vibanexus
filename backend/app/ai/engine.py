import re
from typing import Dict, List, Optional
from app.ai.provider import get_llm_provider
from app.models.ai import (
    AIClassifyRequest,
    AIClassifyResponse,
    AISearchRequest,
    AISearchResponse,
    GISAssistantRequest,
    GISAssistantResponse,
    QueryUnderstanding,
)
from app.models.resource import ResourceCategory, ResourceFormat
from app.services.search_service import search_service

CATEGORY_KEYWORDS = {
    ResourceCategory.KML_KMZ: ["kml", "kmz", "placemark", "keyhole"],
    ResourceCategory.SHAPEFILES: ["shapefile", "shp", "shx", "dbf", "prj"],
    ResourceCategory.GEOJSON: ["geojson", "featurecollection"],
    ResourceCategory.GEOPACKAGE: ["geopackage", "gpkg"],
    ResourceCategory.GEOTIFF_RASTER: ["geotiff", "tiff", "tif", "raster"],
    ResourceCategory.PDF_MAPS: ["pdf map", "printable map", "cartographic pdf"],
    ResourceCategory.IMAGE_MAPS: ["png map", "jpg map", "jpeg map", "map image"],
    ResourceCategory.CAD_DXF: ["cad", "dxf", "dwg", "engineering drawing"],
    ResourceCategory.COORDINATE_DATA: ["coordinate", "waypoint", "csv", "xlsx", "lat", "lon"],
    ResourceCategory.GIS_REFERENCE: ["reference", "projection", "crs", "epsg", "style", "manual", "guide"],
    ResourceCategory.SATELLITE_DATA: ["satellite", "imagery", "earth observation", "landsat", "sentinel"],
    ResourceCategory.DEM: ["dem", "digital elevation", "elevation", "srtm", "terrain"],
    ResourceCategory.ADMINISTRATIVE_BOUNDARIES: ["boundary", "boundaries", "district boundary", "village boundary", "state boundary"],
    ResourceCategory.FOREST_LAND_USE: ["forest", "lulc", "land use", "land cover"],
    ResourceCategory.WATER_RESOURCES: ["river", "watershed", "water", "basin"],
    ResourceCategory.MAP_GALLERY: ["atlas", "wall map", "thematic map", "gallery", "poster"],
    ResourceCategory.GIS_DATA: ["vector", "gis", "wms", "wmts", "spatial"],
}

FORMAT_KEYWORDS = {
    ResourceFormat.GEOJSON: ["geojson"],
    ResourceFormat.SHP: ["shapefile", "shp"],
    ResourceFormat.KML: ["kml"],
    ResourceFormat.KMZ: ["kmz"],
    ResourceFormat.WMS: ["wms"],
    ResourceFormat.WMTS: ["wmts"],
    ResourceFormat.GEOTIFF: ["geotiff", "tiff", "tif"],
    ResourceFormat.DEM: ["dem"],
    ResourceFormat.DXF: ["dxf", "cad"],
    ResourceFormat.PDF: ["pdf"],
    ResourceFormat.CSV: ["csv"],
}

KNOWN_LOCATIONS = [
    "Odisha",
    "Sundargarh",
    "Rourkela",
    "Khordha",
    "Cuttack",
    "Maharashtra",
    "Karnataka",
    "Tamil Nadu",
    "Gujarat",
    "Rajasthan",
    "Uttar Pradesh",
    "West Bengal",
    "Assam",
    "Kerala",
    "India",
]

STOPWORDS = {"find", "show", "download", "available", "data", "for", "the", "and", "with", "all", "covering", "selected"}


class AIEngine:
    def _extract_location(self, query: str, fallback_scope: Optional[str] = None) -> Optional[str]:
        lower = query.lower()
        for loc in KNOWN_LOCATIONS:
            if loc.lower() in lower:
                return loc
        return fallback_scope

    def understand_query(self, query: str, geographic_scope: Optional[str] = None) -> QueryUnderstanding:
        lower = query.lower()
        tokens = [t for t in re.findall(r"[a-z0-9:/-]+", lower) if len(t) > 2 and t not in STOPWORDS]

        inferred_categories: List[ResourceCategory] = []
        for cat, kws in CATEGORY_KEYWORDS.items():
            if any(kw in lower for kw in kws):
                inferred_categories.append(cat)

        inferred_formats: List[ResourceFormat] = []
        for fmt, kws in FORMAT_KEYWORDS.items():
            if any(kw in lower for kw in kws):
                inferred_formats.append(fmt)

        region = self._extract_location(query, geographic_scope)

        return QueryUnderstanding(
            original_query=query,
            keywords=tokens[:10],
            inferred_categories=inferred_categories,
            inferred_formats=inferred_formats,
            inferred_region=region,
            intent_summary=f"Searching private GIS resource catalogue for: {', '.join(tokens[:6]) or query}",
        )

    async def execute_ai_search(self, payload: AISearchRequest) -> AISearchResponse:
        provider = get_llm_provider()
        understanding = self.understand_query(payload.query, payload.geographic_scope)

        detected_cat = understanding.inferred_categories[0] if understanding.inferred_categories else None
        detected_fmts = payload.preferred_formats or understanding.inferred_formats
        primary_fmt = detected_fmts[0] if len(detected_fmts) == 1 else None
        location = understanding.inferred_region

        clean_keywords = " ".join(understanding.keywords[:5]) or payload.query
        items, total, _ = search_service.execute_search(
            q=clean_keywords,
            category=detected_cat,
            state=location if location and location != "India" else None,
            file_format=primary_fmt,
            page_size=payload.limit,
        )

        # Conventional fallback if strict category/location filter yields 0 results
        if total == 0 and (detected_cat or location or primary_fmt):
            items, total, _ = search_service.execute_search(
                q=clean_keywords,
                page_size=payload.limit,
            )

        applied_filters: Dict[str, str] = {}
        if detected_cat:
            applied_filters["category"] = detected_cat.value
        if location:
            applied_filters["location"] = location
        if primary_fmt:
            applied_filters["format"] = primary_fmt.value

        sources = sorted({r.source_agency for r in items})
        if total > 0:
            explanation = (
                f"Found {total} verified catalogue resource(s) matching '{clean_keywords}'"
                + (f" in {location}" if location else "")
                + ". Results are retrieved exclusively from the Central Resource Catalogue."
            )
        else:
            explanation = (
                f"No published catalogue resources currently match '{payload.query}'. "
                "ViBa Nexus does not fabricate datasets. Try broadening your keywords or removing format/location filters."
            )

        return AISearchResponse(
            interpreted_query=clean_keywords,
            detected_category=detected_cat,
            detected_location=location,
            detected_formats=detected_fmts,
            applied_filters=applied_filters,
            matching_resources=items,
            explanation=explanation,
            source_information=sources,
            provider_used=provider.provider_name,
        )

    async def classify_resource(self, payload: AIClassifyRequest) -> AIClassifyResponse:
        provider = get_llm_provider()
        text = f"{payload.title} {payload.description}".lower()

        best_cat = ResourceCategory.GIS_DATA
        best_hits = 0
        for cat, kws in CATEGORY_KEYWORDS.items():
            hits = sum(1 for kw in kws if kw in text)
            if hits > best_hits:
                best_hits = hits
                best_cat = cat

        detected_fmt = None
        for fmt, kws in FORMAT_KEYWORDS.items():
            if any(kw in text for kw in kws):
                detected_fmt = fmt
                break

        tags = [w for w in re.findall(r"[a-z]{4,}", text) if w not in {"with", "from", "that", "this", "data"}][:6]
        confidence = min(0.95, 0.5 + best_hits * 0.15) if best_hits > 0 else 0.45

        return AIClassifyResponse(
            suggested_category=best_cat,
            suggested_format=detected_fmt,
            suggested_tags=list(dict.fromkeys(tags)),
            confidence=confidence,
            provider_used=provider.provider_name,
        )

    async def ask_gis_assistant(self, payload: GISAssistantRequest) -> GISAssistantResponse:
        provider = get_llm_provider()
        system_prompt = (
            "You are the ViBa Nexus GIS & Spatial Data Assistant. "
            "Help users understand CRS projections (e.g., EPSG:4326, EPSG:32643-32646), "
            "file formats (SHP, GeoJSON, KML/KMZ, GeoTIFF, DEM, WMS/WMTS), and dataset licences. "
            "Never fabricate dataset URLs or claim unverified data."
        )
        try:
            answer = await provider.generate(system_prompt=system_prompt, user_prompt=payload.question)
        except Exception as exc:
            answer = f"LLM provider '{provider.provider_name}' could not complete the request ({exc})."
        return GISAssistantResponse(answer=answer, provider_used=provider.provider_name)


ai_engine = AIEngine()
