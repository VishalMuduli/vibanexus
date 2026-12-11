from typing import Dict, List
from app.connectors.base import BaseGovConnector
from app.connectors.departments import (
    BharatMapsConnector,
    DataGovInConnector,
    ForestSurveyConnector,
    GenericDepartmentConnector,
    IndiaWRISConnector,
    ISROBhuvanConnector,
    SurveyOfIndiaConnector,
)


class ConnectorRegistry:
    def __init__(self) -> None:
        self._connectors: Dict[str, BaseGovConnector] = {}
        self._default = GenericDepartmentConnector()
        self._register_defaults()

    def _register_defaults(self) -> None:
        for conn in [
            SurveyOfIndiaConnector(),
            ISROBhuvanConnector(),
            BharatMapsConnector(),
            DataGovInConnector(),
            ForestSurveyConnector(),
            IndiaWRISConnector(),
            self._default,
        ]:
            self.register(conn)

    def register(self, connector: BaseGovConnector) -> None:
        self._connectors[connector.connector_key] = connector

    def get(self, connector_key: str) -> BaseGovConnector:
        return self._connectors.get(connector_key, self._default)

    def list_keys(self) -> List[str]:
        return sorted(self._connectors.keys())


connector_registry = ConnectorRegistry()
