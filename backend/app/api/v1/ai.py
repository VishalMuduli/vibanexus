from fastapi import APIRouter
from app.ai.engine import ai_engine
from app.models.ai import (
    AIClassifyRequest,
    AIClassifyResponse,
    AISearchRequest,
    GISAssistantRequest,
    GISAssistantResponse,
    QueryUnderstanding,
)
from app.models.common import PaginatedResponse
from app.models.resource import CatalogueResource
from app.services.catalogue_service import catalogue_service

router = APIRouter(prefix="/ai", tags=["AI / LLM Engine"])


@router.post("/understand-query", response_model=QueryUnderstanding)
async def understand_query(payload: AISearchRequest):
    """Extract structured categories, formats, and keywords from a natural-language query."""
    return ai_engine.understand_query(payload.query)


@router.post("/search", response_model=PaginatedResponse[CatalogueResource])
async def natural_language_search(payload: AISearchRequest):
    """Execute natural-language resource search using query understanding + catalogue filters."""
    understanding = ai_engine.understand_query(payload.query)
    keyword_query = " ".join(understanding.keywords[:3]) if understanding.keywords else payload.query
    category = understanding.inferred_categories[0] if len(understanding.inferred_categories) == 1 else None
    file_format = understanding.inferred_formats[0] if len(understanding.inferred_formats) == 1 else None

    items, total = catalogue_service.list_resources(
        q=keyword_query,
        category=category,
        file_format=file_format,
        page=1,
        page_size=payload.limit,
    )
    return PaginatedResponse.create(items=items, page=1, page_size=payload.limit, total_items=total)


@router.post("/classify", response_model=AIClassifyResponse)
async def classify_resource(payload: AIClassifyRequest):
    """Suggest category, format, and tags for a resource submission."""
    return await ai_engine.classify_resource(payload)


@router.post("/assistant", response_model=GISAssistantResponse)
async def gis_assistant(payload: GISAssistantRequest):
    """Ask the provider-independent GIS Assistant about formats, CRS, or public data workflows."""
    return await ai_engine.ask_gis_assistant(payload)
