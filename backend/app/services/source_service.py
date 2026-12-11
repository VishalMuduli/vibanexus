from datetime import datetime, timezone
from typing import List
from uuid import uuid4
from app.core.exceptions import NotFoundError
from app.models.source import GovernmentSource, GovernmentSourceCreate, GovernmentSourceUpdate
from app.services.firebase_service import firebase_service

COLLECTION = "sources"

# Official Indian Government Geospatial Portal Registry (metadata only, no fabricated datasets).
DEFAULT_OFFICIAL_SOURCES = [
    {
        "id": "src-soi",
        "name": "Survey of India",
        "short_code": "SOI",
        "department": "Department of Science & Technology, Government of India",
        "connector_key": "survey_of_india",
        "base_url": "https://onlinemaps.surveyofindia.gov.in",
        "portal_url": "https://www.surveyofindia.gov.in",
        "licence_default": "National Geospatial Policy / SOI Open Series Map Terms",
        "access_policy_notes": "Respect SOI registration and non-commercial/attribution requirements.",
        "is_active": True,
    },
    {
        "id": "src-bhuvan",
        "name": "ISRO Bhuvan",
        "short_code": "BHUVAN",
        "department": "National Remote Sensing Centre (NRSC), ISRO",
        "connector_key": "isro_bhuvan",
        "base_url": "https://bhuvan-app1.nrsc.gov.in",
        "portal_url": "https://bhuvan.nrsc.gov.in",
        "licence_default": "NRSC/ISRO Bhuvan Open Data & WMS Terms",
        "access_policy_notes": "Requires attribution to NRSC/ISRO; respect WMS/WMTS rate limits.",
        "is_active": True,
    },
    {
        "id": "src-bharatmaps",
        "name": "Bharat Maps",
        "short_code": "BHARATMAPS",
        "department": "National Informatics Centre (NIC), MeitY",
        "connector_key": "bharat_maps",
        "base_url": "https://bharatmaps.gov.in",
        "portal_url": "https://bharatmaps.gov.in",
        "licence_default": "NIC Bharat Maps Service Terms",
        "access_policy_notes": "Official NIC multi-layer GIS services; adhere to NIC API usage policies.",
        "is_active": True,
    },
    {
        "id": "src-datagovin",
        "name": "Data.gov.in (OGD India)",
        "short_code": "OGD",
        "department": "National Informatics Centre (NIC), Open Government Data Platform",
        "connector_key": "data_gov_in",
        "base_url": "https://api.data.gov.in",
        "portal_url": "https://www.data.gov.in",
        "licence_default": "Government Open Data License - India (GODL)",
        "access_policy_notes": "API key recommended for higher rate limits via data.gov.in.",
        "is_active": True,
    },
    {
        "id": "src-fsi",
        "name": "Forest Survey of India",
        "short_code": "FSI",
        "department": "Ministry of Environment, Forest and Climate Change",
        "connector_key": "forest_survey",
        "base_url": "https://fsi.nic.in",
        "portal_url": "https://fsi.nic.in",
        "licence_default": "Government of India / FSI Attribution Terms",
        "access_policy_notes": "Official forest cover and ISFR reports.",
        "is_active": True,
    },
    {
        "id": "src-indiawris",
        "name": "India-WRIS",
        "short_code": "WRIS",
        "department": "Ministry of Jal Shakti & NRSC",
        "connector_key": "india_wris",
        "base_url": "https://indiawris.gov.in",
        "portal_url": "https://indiawris.gov.in",
        "licence_default": "India-WRIS Public Water Resources Data Policy",
        "access_policy_notes": "Hydrological and watershed datasets; preserve agency attribution.",
        "is_active": True,
    },
]


class SourceService:
    def seed_default_sources_if_empty(self) -> None:
        existing = firebase_service.list_documents(COLLECTION)
        if existing:
            return
        now = datetime.now(timezone.utc).isoformat()
        for src in DEFAULT_OFFICIAL_SOURCES:
            record = {
                **src,
                "last_synced_at": None,
                "created_at": now,
                "updated_at": now,
            }
            firebase_service.set_document(COLLECTION, record["id"], record)

    def list_sources(self, active_only: bool = False) -> List[GovernmentSource]:
        self.seed_default_sources_if_empty()
        docs = firebase_service.list_documents(COLLECTION)
        sources = [GovernmentSource(**doc) for doc in docs]
        if active_only:
            sources = [s for s in sources if s.is_active]
        return sorted(sources, key=lambda s: s.name.lower())

    def get_source(self, source_id: str) -> GovernmentSource:
        self.seed_default_sources_if_empty()
        doc = firebase_service.get_document(COLLECTION, source_id)
        if not doc:
            raise NotFoundError("GovernmentSource", source_id)
        return GovernmentSource(**doc)

    def create_source(self, payload: GovernmentSourceCreate) -> GovernmentSource:
        now = datetime.now(timezone.utc).isoformat()
        source_id = f"src-{uuid4().hex[:10]}"
        record = {
            "id": source_id,
            **payload.model_dump(mode="json"),
            "last_synced_at": None,
            "created_at": now,
            "updated_at": now,
        }
        firebase_service.set_document(COLLECTION, source_id, record)
        return GovernmentSource(**record)

    def update_source(self, source_id: str, payload: GovernmentSourceUpdate) -> GovernmentSource:
        existing = self.get_source(source_id).model_dump(mode="json")
        updates = payload.model_dump(mode="json", exclude_unset=True)
        existing.update(updates)
        existing["updated_at"] = datetime.now(timezone.utc).isoformat()
        firebase_service.set_document(COLLECTION, source_id, existing)
        return GovernmentSource(**existing)

    def delete_source(self, source_id: str) -> None:
        if not firebase_service.delete_document(COLLECTION, source_id):
            raise NotFoundError("GovernmentSource", source_id)


source_service = SourceService()
