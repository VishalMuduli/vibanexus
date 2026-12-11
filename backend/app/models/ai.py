from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from app.models.resource import CatalogueResource, ResourceCategory, ResourceFormat


class AISearchRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=500)
    limit: int = Field(default=10, ge=1, le=50)
    conversation_context: Optional[str] = None
    preferred_formats: List[ResourceFormat] = Field(default_factory=list)
    geographic_scope: Optional[str] = None


class QueryUnderstanding(BaseModel):
    original_query: str
    keywords: List[str]
    inferred_categories: List[ResourceCategory] = Field(default_factory=list)
    inferred_formats: List[ResourceFormat] = Field(default_factory=list)
    inferred_region: Optional[str] = None
    intent_summary: str


class AISearchResponse(BaseModel):
    interpreted_query: str
    detected_category: Optional[ResourceCategory] = None
    detected_location: Optional[str] = None
    detected_formats: List[ResourceFormat] = Field(default_factory=list)
    applied_filters: Dict[str, Any] = Field(default_factory=dict)
    matching_resources: List[CatalogueResource] = Field(default_factory=list)
    explanation: str
    source_information: List[str] = Field(default_factory=list)
    provider_used: str = "fallback"


class AIClassifyRequest(BaseModel):
    title: str
    description: str
    source_agency: Optional[str] = None


class AIClassifyResponse(BaseModel):
    suggested_category: ResourceCategory
    suggested_format: Optional[ResourceFormat] = None
    suggested_tags: List[str] = Field(default_factory=list)
    confidence: float = Field(..., ge=0.0, le=1.0)
    provider_used: str


class GISAssistantRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=1500)
    context_resource_id: Optional[str] = None


class GISAssistantResponse(BaseModel):
    answer: str
    provider_used: str
    disclaimer: str = (
        "Guidance is informational. Always verify official agency licences and CRS specifications before production use."
    )
