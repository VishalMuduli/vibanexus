import re
from typing import List
from app.ai.provider import get_llm_provider
from app.models.ai import (
    AIClassifyRequest,
    AIClassifyResponse,
    GISAssistantRequest,
    GISAssistantResponse,
    QueryUnderstanding,
)
from app.models.resource import ResourceCategory, ResourceFormat


CATEGORY_KEYWORDS = {
    ResourceCategory.TOPOSHEET: ["toposheet", "topo", "1:50000", "1:25000", "osm", "open series map", "soi"],
    ResourceCategory.SATELLITE_DATA: ["satellite", "dem", "srtm", "cartosat", "resourcesat", "lulc", "ndvi", "imagery"],
    ResourceCategory.GOVERNMENT_DOCUMENT: ["report", "policy", "gazette", "pdf", "manual", "guideline", "isfr"],
    ResourceCategory.MAP_GALLERY: ["atlas", "wall map", "thematic map", "gallery", "poster"],
    ResourceCategory.GIS_DATA: ["shapefile", "geojson", "kml", "kmz", "wms", "wmts", "boundary", "watershed", "vector"],
}

FORMAT_KEYWORDS = {
    ResourceFormat.GEOJSON: ["geojson"],
    ResourceFormat.SHP: ["shapefile", "shp"],
    ResourceFormat.KML: ["kml"],
    ResourceFormat.KMZ: ["kmz"],
    ResourceFormat.WMS: ["wms"],
    ResourceFormat.WMTS: ["wmts"],
    ResourceFormat.GEOTIFF: ["geotiff", "tiff", "tif"],
    ResourceFormat.DEM: ["dem", "elevation"],
    ResourceFormat.PDF: ["pdf"],
    ResourceFormat.CSV: ["csv"],
}


class AIEngine:
    def understand_query(self, query: str) -> QueryUnderstanding:
        lower = query.lower()
        tokens = [t for t in re.findall(r"[a-z0-9:/-]+", lower) if len(t) > 2]

        inferred_categories: List[ResourceCategory] = []
        for cat, kws in CATEGORY_KEYWORDS.items():
            if any(kw in lower for kw in kws):
                inferred_categories.append(cat)

        inferred_formats: List[ResourceFormat] = []
        for fmt, kws in FORMAT_KEYWORDS.items():
            if any(kw in lower for kw in kws):
                inferred_formats.append(fmt)

        return QueryUnderstanding(
            original_query=query,
            keywords=tokens[:10],
            inferred_categories=inferred_categories,
            inferred_formats=inferred_formats,
            intent_summary=(
                f"Searching public geospatial catalogue for keywords: {', '.join(tokens[:6]) or query}"
            ),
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
            "You are the ViBa Nexus GIS & Public Geospatial Data Assistant. "
            "Help users understand CRS projections (e.g., EPSG:4326, EPSG:32643-32646 for India UTM), "
            "file formats (SHP, GeoJSON, KML/KMZ, GeoTIFF, DEM, WMS/WMTS), and official Indian government data licences. "
            "Never fabricate dataset URLs or claim unverified official data."
        )
        try:
            answer = await provider.generate(system_prompt=system_prompt, user_prompt=payload.question)
        except Exception as exc:
            answer = f"LLM provider '{provider.provider_name}' could not complete the request ({exc})."
        return GISAssistantResponse(answer=answer, provider_used=provider.provider_name)


ai_engine = AIEngine()
