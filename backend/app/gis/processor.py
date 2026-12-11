import io
import json
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List
import httpx
from app.models.gis import GISEngineCapabilities, GISInspectionResult, WMSLayerSummary

try:
    import shapely.geometry as shp_geom
    HAS_SHAPELY = True
except ImportError:  # pragma: no cover
    shp_geom = None
    HAS_SHAPELY = False

try:
    import geopandas as gpd  # type: ignore[import-not-found] # noqa: F401
    HAS_GEOPANDAS = True
except ImportError:  # pragma: no cover
    HAS_GEOPANDAS = False

try:
    import fiona  # type: ignore[import-not-found] # noqa: F401
    HAS_FIONA = True
except ImportError:  # pragma: no cover
    HAS_FIONA = False

try:
    import rasterio  # type: ignore[import-not-found] # noqa: F401
    HAS_RASTERIO = True
except ImportError:  # pragma: no cover
    HAS_RASTERIO = False


class GISProcessor:
    def get_capabilities(self) -> GISEngineCapabilities:
        return GISEngineCapabilities(
            supported_formats=["GEOJSON", "KML", "KMZ", "SHP", "WMS", "WMTS", "GEOTIFF", "DEM"],
            libraries_available={
                "shapely": HAS_SHAPELY,
                "geopandas": HAS_GEOPANDAS,
                "fiona": HAS_FIONA,
                "rasterio": HAS_RASTERIO,
            },
        )

    def detect_format_from_bytes(self, filename: str, data: bytes) -> str:
        """Detect actual GIS format from file content/magic bytes rather than filename alone."""
        if data[:4] in (b"II*\x00", b"MM\x00*"):
            return "GEOTIFF"
        if data[:15] == b"SQLite format 3":
            return "GPKG"
        if data[:4] == b"PK\x03\x04":
            try:
                with zipfile.ZipFile(io.BytesIO(data)) as zf:
                    names = [n.lower() for n in zf.namelist()]
                    if any(n.endswith(".kml") for n in names):
                        return "KMZ"
                    if any(n.endswith(".shp") for n in names):
                        return "SHP"
            except Exception:
                return "OTHER"
        head = data[:512].lstrip()
        if head.startswith(b"{"):
            try:
                parsed = json.loads(data.decode("utf-8"))
                if isinstance(parsed, dict) and parsed.get("type") in (
                    "FeatureCollection",
                    "Feature",
                    "Point",
                    "Polygon",
                    "MultiPolygon",
                    "LineString",
                ):
                    return "GEOJSON"
            except Exception:
                pass
        if b"<kml" in head.lower():
            return "KML"
        if b"<gml" in head.lower():
            return "GML"
        return filename.rsplit(".", 1)[-1].upper() if "." in filename else "OTHER"

    def validate_shapefile_zip(self, data: bytes) -> List[str]:
        """Verify that a Shapefile ZIP package includes SHP, SHX, DBF, and PRJ without extracting."""
        warnings: List[str] = []
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            names = zf.namelist()
            for n in names:
                if ".." in n or n.startswith(("/", "\\")):
                    raise ValueError(f"Unsafe archive entry path detected: {n}")
            lower_exts = {n.rsplit(".", 1)[-1].lower() for n in names if "." in n}
            for req in ("shp", "shx", "dbf", "prj"):
                if req not in lower_exts:
                    warnings.append(f"Shapefile package is missing recommended .{req} component.")
        return warnings

    def inspect_bytes(self, filename: str, data: bytes) -> GISInspectionResult:
        lower = filename.lower()
        if lower.endswith((".geojson", ".json")):
            return self._inspect_geojson(data)
        if lower.endswith(".kml"):
            return self._inspect_kml(data)
        if lower.endswith(".kmz"):
            return self._inspect_kmz(data)
        if lower.endswith((".tif", ".tiff")):
            return self._inspect_raster_bytes(data)
        if lower.endswith((".shp", ".zip")):
            return GISInspectionResult(
                format="SHP",
                warnings=(
                    []
                    if HAS_GEOPANDAS or HAS_FIONA
                    else ["Install requirements-gis.txt (GeoPandas/Fiona/GDAL) for full Shapefile inspection."]
                ),
            )
        return GISInspectionResult(
            format="OTHER",
            warnings=[f"Unsupported or unrecognized GIS file extension for '{filename}'."],
        )

    def _inspect_geojson(self, data: bytes) -> GISInspectionResult:
        parsed = json.loads(data.decode("utf-8"))
        features = parsed.get("features", []) if parsed.get("type") == "FeatureCollection" else [parsed]
        geom_types: List[str] = []
        props_schema: Dict[str, str] = {}
        minx = miny = float("inf")
        maxx = maxy = float("-inf")
        has_bounds = False

        for feat in features:
            geom = feat.get("geometry") if isinstance(feat, dict) else None
            if geom and geom.get("type"):
                gtype = geom["type"]
                if gtype not in geom_types:
                    geom_types.append(gtype)
                if HAS_SHAPELY:
                    try:
                        s = shp_geom.shape(geom)
                        b = s.bounds
                        minx, miny = min(minx, b[0]), min(miny, b[1])
                        maxx, maxy = max(maxx, b[2]), max(maxy, b[3])
                        has_bounds = True
                    except Exception:
                        pass
            props = feat.get("properties") if isinstance(feat, dict) else None
            if isinstance(props, dict):
                for k, v in props.items():
                    if k not in props_schema:
                        props_schema[k] = type(v).__name__

        preview = (
            {"type": "FeatureCollection", "features": features[:50]}
            if parsed.get("type") == "FeatureCollection"
            else parsed
        )

        return GISInspectionResult(
            format="GEOJSON",
            crs="EPSG:4326",
            feature_count=len(features),
            bounds=[minx, miny, maxx, maxy] if has_bounds else None,
            geometry_types=geom_types,
            properties_schema=props_schema,
            preview_geojson=preview,
        )

    def _inspect_kml(self, data: bytes) -> GISInspectionResult:
        root = ET.fromstring(data.decode("utf-8", errors="replace"))
        placemarks = root.findall(".//{http://www.opengis.net/kml/2.2}Placemark")
        if not placemarks:
            placemarks = root.findall(".//Placemark")
        return GISInspectionResult(
            format="KML",
            crs="EPSG:4326",
            feature_count=len(placemarks),
            geometry_types=["KML_Placemark"] if placemarks else [],
        )

    def _inspect_kmz(self, data: bytes) -> GISInspectionResult:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            kml_names = [n for n in zf.namelist() if n.lower().endswith(".kml")]
            if not kml_names:
                return GISInspectionResult(format="KMZ", warnings=["No .kml entry found inside KMZ archive."])
            kml_data = zf.read(kml_names[0])
            res = self._inspect_kml(kml_data)
            res.format = "KMZ"
            return res

    def _inspect_raster_bytes(self, data: bytes) -> GISInspectionResult:
        if not HAS_RASTERIO:
            return GISInspectionResult(
                format="GEOTIFF",
                warnings=["Rasterio/GDAL is not installed in this runtime. Install requirements-gis.txt for TIFF/DEM inspection."],
            )
        with rasterio.MemoryFile(data) as memfile:
            with memfile.open() as dataset:
                b = dataset.bounds
                return GISInspectionResult(
                    format="GEOTIFF",
                    crs=str(dataset.crs) if dataset.crs else None,
                    bounds=[b.left, b.bottom, b.right, b.top],
                    raster_band_count=dataset.count,
                    raster_width=dataset.width,
                    raster_height=dataset.height,
                )

    async def fetch_wms_capabilities(self, service_url: str, service_type: str = "WMS") -> List[WMSLayerSummary]:
        sep = "&" if "?" in service_url else "?"
        cap_url = f"{service_url}{sep}service={service_type}&request=GetCapabilities"
        async with httpx.AsyncClient(follow_redirects=True, timeout=15.0) as client:
            resp = await client.get(cap_url)
            resp.raise_for_status()
            root = ET.fromstring(resp.text)

        layers: List[WMSLayerSummary] = []
        for layer_el in root.findall(".//{http://www.opengis.net/wms}Layer"):
            name_el = layer_el.find("{http://www.opengis.net/wms}Name")
            title_el = layer_el.find("{http://www.opengis.net/wms}Title")
            if name_el is not None and name_el.text:
                layers.append(
                    WMSLayerSummary(
                        name=name_el.text.strip(),
                        title=title_el.text.strip() if title_el is not None and title_el.text else name_el.text.strip(),
                    )
                )
        return layers[:100]


gis_processor = GISProcessor()
