from typing import Any, Dict, List
from app.connectors.base import BaseGovConnector
from app.models.resource import CatalogueResourceCreate
from app.models.source import GovernmentSource


class SurveyOfIndiaConnector(BaseGovConnector):
    connector_key = "survey_of_india"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # SOI Open Series Maps (OSM) require portal session/authentication for bulk index.
        # Live discovery adapter hooks in here without fabricating unverified records.
        return []


class ISROBhuvanConnector(BaseGovConnector):
    connector_key = "isro_bhuvan"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # Bhuvan OGC WMS/WMTS GetCapabilities integration point.
        return []


class BharatMapsConnector(BaseGovConnector):
    connector_key = "bharat_maps"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # NIC Bharat Maps REST/OGC layer catalogue integration point.
        return []


class DataGovInConnector(BaseGovConnector):
    connector_key = "data_gov_in"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # OGD Platform India API integration point (uses DATA_GOV_IN_API_KEY when configured).
        return []


class ForestSurveyConnector(BaseGovConnector):
    connector_key = "forest_survey"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # FSI India State of Forest Report & geospatial layers integration point.
        return []


class IndiaWRISConnector(BaseGovConnector):
    connector_key = "india_wris"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        # India-WRIS hydrological/watershed layers integration point.
        return []


class GenericDepartmentConnector(BaseGovConnector):
    """Fallback connector for any additional Government Department registered in Firestore."""

    connector_key = "generic_department"

    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        return await self._probe_url(str(source.portal_url))

    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        return []
