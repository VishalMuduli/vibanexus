from typing import List
from fastapi import APIRouter, File, UploadFile
from app.core.exceptions import ExternalSourceError
from app.gis.processor import gis_processor
from app.models.gis import (
    GISEngineCapabilities,
    GISInspectionResult,
    WMSCapabilitiesRequest,
    WMSLayerSummary,
)

router = APIRouter(prefix="/gis", tags=["GIS Engine"])


@router.get("/capabilities", response_model=GISEngineCapabilities)
async def get_gis_capabilities():
    """Report supported GIS formats and installed geospatial processing libraries."""
    return gis_processor.get_capabilities()


@router.post("/inspect", response_model=GISInspectionResult)
async def inspect_gis_file(file: UploadFile = File(...)):
    """Inspect uploaded KML, KMZ, GeoJSON, SHP, or GeoTIFF/DEM metadata and preview geometry."""
    data = await file.read()
    return gis_processor.inspect_bytes(file.filename or "unknown", data)


@router.post("/wms/capabilities", response_model=List[WMSLayerSummary])
async def inspect_wms_capabilities(payload: WMSCapabilitiesRequest):
    """Fetch and parse OGC WMS/WMTS GetCapabilities layers from a government map server."""
    try:
        return await gis_processor.fetch_wms_capabilities(
            service_url=payload.service_url,
            service_type=payload.service_type,
        )
    except Exception as exc:
        raise ExternalSourceError(source=payload.service_url, reason=str(exc))
