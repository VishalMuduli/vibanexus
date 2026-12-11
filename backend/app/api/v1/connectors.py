from fastapi import APIRouter
from app.connectors.registry import connector_registry
from app.services.source_service import source_service

router = APIRouter(prefix="/connectors", tags=["Government Connectors"])


@router.get("")
async def list_connectors():
    """List available government data connector keys."""
    return {"connectors": connector_registry.list_keys()}


@router.get("/{source_id}/health")
async def check_connector_health(source_id: str):
    """Probe reachability of the registered official government portal."""
    source = source_service.get_source(source_id)
    connector = connector_registry.get(source.connector_key)
    result = await connector.check_health(source)
    return {"source_id": source.id, "connector_key": source.connector_key, "health": result}
