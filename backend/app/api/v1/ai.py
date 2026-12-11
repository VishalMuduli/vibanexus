from fastapi import APIRouter
from app.ai.engine import ai_engine
from app.models.ai import (
    AIClassifyRequest,
    AIClassifyResponse,
    AISearchRequest,
    AISearchResponse,
    GISAssistantRequest,
    GISAssistantResponse,
    QueryUnderstanding,
)

router = APIRouter(prefix="/ai", tags=["AI / LLM Engine"])


@router.post("/understand-query", response_model=QueryUnderstanding)
async def understand_query(payload: AISearchRequest):
    """Extract structured categories, formats, and keywords from a natural-language query."""
    return ai_engine.understand_query(payload.query, payload.geographic_scope)


@router.post("/search", response_model=AISearchResponse)
async def natural_language_search(payload: AISearchRequest):
    """Execute natural-language AI search against verified catalogue records with conventional fallback."""
    return await ai_engine.execute_ai_search(payload)


@router.post("/classify", response_model=AIClassifyResponse)
async def classify_resource(payload: AIClassifyRequest):
    """Suggest category, format, and tags for a resource submission."""
    return await ai_engine.classify_resource(payload)


@router.post("/assistant", response_model=GISAssistantResponse)
async def gis_assistant(payload: GISAssistantRequest):
    """Ask the provider-independent GIS Assistant about formats, CRS, or public data workflows."""
    return await ai_engine.ask_gis_assistant(payload)
