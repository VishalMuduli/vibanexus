from abc import ABC, abstractmethod
from typing import Any, Dict, List
import httpx
from app.models.resource import CatalogueResourceCreate
from app.models.source import GovernmentSource


class BaseGovConnector(ABC):
    """
    Base interface for all Government Data Connectors.
    Connectors must preserve official attribution, respect agency access policies,
    and never fabricate dataset records.
    """

    connector_key: str = "base"

    @abstractmethod
    async def check_health(self, source: GovernmentSource) -> Dict[str, Any]:
        """Verify portal/API reachability for the registered government source."""
        raise NotImplementedError

    @abstractmethod
    async def discover_resources(
        self, source: GovernmentSource, query: str = "", limit: int = 20
    ) -> List[CatalogueResourceCreate]:
        """
        Discover publicly available resources from the official source.
        Must return only verified records retrieved from the official endpoint.
        """
        raise NotImplementedError

    async def _probe_url(self, url: str) -> Dict[str, Any]:
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=10.0) as client:
                resp = await client.head(url)
                return {
                    "url": url,
                    "reachable": 200 <= resp.status_code < 400,
                    "status_code": resp.status_code,
                }
        except Exception as exc:
            return {"url": url, "reachable": False, "error": str(exc)}
