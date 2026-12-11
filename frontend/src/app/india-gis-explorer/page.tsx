'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Compass,
  Crosshair,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type {
  BoundaryHierarchyResponse,
  BoundaryRecord,
  BoundarySummary,
  CatalogueResource,
  CoordinateLookupResponse,
  GISInspectionResult,
  GovernmentSource,
  IndiaGisLayerCount,
} from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

const LEVEL_OPTIONS = [
  { value: '', label: 'All Administrative Levels' },
  { value: 'state', label: 'State' },
  { value: 'union_territory', label: 'Union Territory' },
  { value: 'district', label: 'District' },
  { value: 'sub_district', label: 'Sub-District' },
  { value: 'tehsil', label: 'Tehsil' },
  { value: 'taluk', label: 'Taluk' },
  { value: 'tahasil', label: 'Tahasil (Odisha)' },
  { value: 'block', label: 'Block' },
  { value: 'gram_panchayat', label: 'Gram Panchayat' },
  { value: 'village', label: 'Village' },
  { value: 'municipal_corporation', label: 'Municipal Corporation' },
  { value: 'municipality', label: 'Municipality' },
  { value: 'nac', label: 'Notified Area Council (NAC)' },
  { value: 'census_town', label: 'Census Town' },
  { value: 'ulb', label: 'Urban Local Body (ULB)' },
];

function formatLevelLabel(level: string): string {
  return level.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function IndiaGisExplorerPage() {
  // Published states & hierarchy
  const [states, setStates] = useState<BoundarySummary[]>([]);
  const [layers, setLayers] = useState<IndiaGisLayerCount[]>([]);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [selectedBoundary, setSelectedBoundary] = useState<BoundaryRecord | null>(null);
  const [hierarchy, setHierarchy] = useState<BoundaryHierarchyResponse | null>(null);

  // Search & Coordinate Lookup
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLevel, setSearchLevel] = useState('');
  const [searchResults, setSearchResults] = useState<BoundarySummary[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [latInput, setLatInput] = useState('');
  const [lonInput, setLonInput] = useState('');
  const [lookupResult, setLookupResult] = useState<CoordinateLookupResponse | null>(null);
  const [markerCoords, setMarkerCoords] = useState<{ lat: number; lon: number; label?: string } | null>(null);

  // Selected-area catalogue resources
  const [areaResources, setAreaResources] = useState<CatalogueResource[]>([]);
  const [areaResourcesTotal, setAreaResourcesTotal] = useState(0);

  // Local inspection & WMS + Map UI controls
  const [inspection, setInspection] = useState<GISInspectionResult | null>(null);
  const [layerVisible, setLayerVisible] = useState(true);
  const [wmsUrl, setWmsUrl] = useState('');
  const [wmsLayers, setWmsLayers] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statesRes, layersRes, sourcesRes] = await Promise.all([
        apiClient.indiaGis.listStates(50),
        apiClient.indiaGis.listLayers(),
        apiClient.indiaGis.listSources(),
      ]);
      setStates(statesRes.items);
      setLayers(layersRes);
      setSources(sourcesRes);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load India GIS Explorer metadata.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const selectBoundary = async (boundaryId: string) => {
    setError(null);
    try {
      const [record, hier] = await Promise.all([
        apiClient.indiaGis.getBoundary(boundaryId),
        apiClient.indiaGis.getHierarchy(boundaryId),
      ]);
      setSelectedBoundary(record);
      setHierarchy(hier);
      setLayerVisible(true);

      const stateFilter =
        record.state_name ||
        (record.level === 'state' || record.level === 'union_territory' ? record.name : undefined);
      const districtFilter =
        record.district_name || (record.level === 'district' ? record.name : undefined);

      const res = await apiClient.indiaGis.listAreaResources({
        state: stateFilter || undefined,
        district: districtFilter || undefined,
        page_size: 8,
      });
      setAreaResources(res.items);
      setAreaResourcesTotal(res.meta.total_items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load selected administrative boundary.');
    }
  };

  const handleBoundarySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearching(true);
    setError(null);
    try {
      const res = await apiClient.indiaGis.search({
        q: searchQuery.trim() || undefined,
        level: searchLevel || undefined,
        page_size: 25,
      });
      setSearchResults(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Geographic search failed.');
    } finally {
      setSearching(false);
    }
  };

  const runCoordinateLookup = async (lat: number, lon: number) => {
    setError(null);
    setMarkerCoords({ lat, lon, label: `Query (${lat}, ${lon})` });
    try {
      const res = await apiClient.indiaGis.lookupCoordinates(lat, lon);
      setLookupResult(res);
      if (res.matches.length > 0) {
        const mostSpecific = res.matches[res.matches.length - 1];
        await selectBoundary(mostSpecific.boundary_id);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Coordinate lookup failed.');
    }
  };

  const handleCoordinateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latInput);
    const lon = Number(lonInput);
    if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError('Enter valid WGS84 coordinates: Latitude [-90, 90] and Longitude [-180, 180].');
      return;
    }
    await runCoordinateLookup(lat, lon);
  };

  const handleMapClick = (lat: number, lon: number) => {
    setLatInput(String(lat));
    setLonInput(String(lon));
    void runCoordinateLookup(lat, lon);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const result = await apiClient.inspectGisFile(file);
      setInspection(result);
      setLayerVisible(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to inspect GIS file.');
    }
  };

  const handleResetView = () => {
    setSelectedBoundary(null);
    setHierarchy(null);
    setLookupResult(null);
    setMarkerCoords(null);
    setAreaResources([]);
    setAreaResourcesTotal(0);
    setResetSignal((n) => n + 1);
  };

  const activeGeoJsonOverlay: Record<string, unknown> | null = layerVisible
    ? (selectedBoundary?.geometry
        ? {
            type: 'Feature',
            properties: {
              name: selectedBoundary.name,
              level: selectedBoundary.level,
            },
            geometry: selectedBoundary.geometry,
          }
        : inspection?.preview_geojson || null)
    : null;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'India GIS Explorer' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1>India GIS Explorer</h1>
          <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
            Explore India&apos;s verified administrative geography, navigate State/District/Sub-District/Block/Village
            hierarchies, run coordinate lookups, and discover official geospatial datasets for any selected region.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleResetView}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset India View
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsFullscreen((v) => !v)}>
            {isFullscreen ? (
              <>
                <Minimize2 className="mr-1.5 h-3.5 w-3.5" /> Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="mr-1.5 h-3.5 w-3.5" /> Fullscreen Map
              </>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorMessage message={error} onRetry={loadInitial} />
        </div>
      )}

      {/* Geographic Hierarchy Breadcrumb */}
      <Card className="mb-6 bg-surface-muted p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={handleResetView}
            className="font-semibold text-navy hover:text-teal"
          >
            India
          </button>
          {hierarchy?.ancestors.map((anc) => (
            <React.Fragment key={anc.boundary_id}>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
              <button
                type="button"
                onClick={() => void selectBoundary(anc.boundary_id)}
                className="font-medium text-navy hover:text-teal"
              >
                {anc.name} ({formatLevelLabel(anc.level)})
              </button>
            </React.Fragment>
          ))}
          {selectedBoundary && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
              <span className="rounded bg-teal/10 px-2 py-0.5 font-semibold text-teal">
                {selectedBoundary.name} ({formatLevelLabel(selectedBoundary.level)})
              </span>
            </>
          )}
          {!selectedBoundary && (
            <span className="ml-2 text-ink-muted">
              — Select a published administrative boundary below or click on the map to inspect coordinates.
            </span>
          )}
        </div>
      </Card>

      <div className={`grid gap-6 ${isFullscreen ? 'grid-cols-1' : 'lg:grid-cols-4'}`}>
        {/* Left Navigation, Search & Layer Controls */}
        {!isFullscreen && (
          <div className="space-y-4 lg:col-span-1">
            {/* Search Administrative Areas */}
            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <Search className="h-4 w-4 text-teal" /> Geographic Search
              </h2>
              <form onSubmit={handleBoundarySearch} className="mt-3 space-y-2.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="State, district, tahasil, village, PIN..."
                  aria-label="Search administrative boundary"
                  className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink focus:border-teal focus:outline-none"
                />
                <select
                  value={searchLevel}
                  onChange={(e) => setSearchLevel(e.target.value)}
                  aria-label="Administrative Level"
                  className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink focus:border-teal focus:outline-none"
                >
                  {LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" className="flex-1" disabled={searching}>
                    {searching ? 'Searching...' : 'Search'}
                  </Button>
                  {searchResults !== null && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchLevel('');
                        setSearchResults(null);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </form>

              {searchResults !== null && (
                <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto border-t border-surface-border pt-2.5">
                  {searchResults.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      No verified published boundaries match your query.
                    </p>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.boundary_id}
                        type="button"
                        onClick={() => void selectBoundary(item.boundary_id)}
                        className="flex w-full items-center justify-between rounded border border-surface-border bg-surface-muted px-2.5 py-1.5 text-left text-xs hover:border-teal"
                      >
                        <span className="font-medium text-navy">{item.name}</span>
                        <span className="text-[11px] text-ink-muted">{formatLevelLabel(item.level)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </Card>

            {/* Coordinate Lookup */}
            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <Crosshair className="h-4 w-4 text-teal" /> Coordinate Lookup
              </h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                Enter WGS84 decimal degrees or click anywhere on the map.
              </p>
              <form onSubmit={handleCoordinateSubmit} className="mt-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    placeholder="Lat (e.g. 22.1)"
                    aria-label="Latitude"
                    className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={lonInput}
                    onChange={(e) => setLonInput(e.target.value)}
                    placeholder="Lon (e.g. 84.1)"
                    aria-label="Longitude"
                    className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
                  />
                </div>
                <Button type="submit" variant="outline" size="sm" className="w-full">
                  Lookup Boundary
                </Button>
              </form>
              {lookupResult && (
                <div className="mt-2.5 border-t border-surface-border pt-2 text-xs">
                  <p className="text-ink-muted">{lookupResult.message}</p>
                  {lookupResult.matches.length > 0 && (
                    <div className="mt-1.5 space-y-1">
                      {lookupResult.matches.map((m) => (
                        <button
                          key={m.boundary_id}
                          type="button"
                          onClick={() => void selectBoundary(m.boundary_id)}
                          className="block w-full rounded bg-surface-muted px-2 py-1 text-left font-medium text-navy hover:text-teal"
                        >
                          {m.name} ({formatLevelLabel(m.level)})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* Hierarchy Browser (States / Children) */}
            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <Compass className="h-4 w-4 text-teal" /> Administrative Hierarchy
              </h2>
              {loading ? (
                <p className="mt-2 text-xs text-ink-muted">Loading verified boundaries...</p>
              ) : selectedBoundary && hierarchy ? (
                <div className="mt-2.5 space-y-2">
                  <p className="text-xs font-medium text-ink">
                    Sub-divisions of {selectedBoundary.name}:
                  </p>
                  {hierarchy.children.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      No published child boundaries imported under {selectedBoundary.name}.
                    </p>
                  ) : (
                    <div className="max-h-48 space-y-1 overflow-y-auto">
                      {hierarchy.children.map((ch) => (
                        <button
                          key={ch.boundary_id}
                          type="button"
                          onClick={() => void selectBoundary(ch.boundary_id)}
                          className="flex w-full items-center justify-between rounded border border-surface-border px-2.5 py-1.5 text-left text-xs hover:border-teal"
                        >
                          <span className="font-medium text-navy">{ch.name}</span>
                          <span className="text-[11px] text-ink-muted">{formatLevelLabel(ch.level)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : states.length === 0 ? (
                <p className="mt-2 text-xs text-ink-muted">
                  No verified state or union territory boundaries have been published yet. Administrators can import official GeoJSON/CSV boundaries in the Admin Portal.
                </p>
              ) : (
                <div className="mt-2.5 max-h-48 space-y-1 overflow-y-auto">
                  {states.map((st) => (
                    <button
                      key={st.boundary_id}
                      type="button"
                      onClick={() => void selectBoundary(st.boundary_id)}
                      className="flex w-full items-center justify-between rounded border border-surface-border px-2.5 py-1.5 text-left text-xs hover:border-teal"
                    >
                      <span className="font-medium text-navy">{st.name}</span>
                      <span className="text-[11px] text-ink-muted">{formatLevelLabel(st.level)}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>

            {/* Layer & Local GIS File / WMS */}
            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <Layers className="h-4 w-4 text-teal" /> Layer Controls
              </h2>
              {layers.length > 0 && (
                <div className="mt-2 space-y-1 border-b border-surface-border pb-2.5 text-xs">
                  {layers.map((ly) => (
                    <div key={ly.level} className="flex items-center justify-between text-ink-muted">
                      <span>{formatLevelLabel(ly.level)}</span>
                      <span className="font-mono text-navy">{ly.geometry_records}/{ly.total_records}</span>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setLayerVisible((v) => !v)}
                className="mt-2.5 flex w-full items-center justify-between rounded border border-surface-border px-2.5 py-1.5 text-xs text-navy hover:border-teal"
              >
                <span>Boundary / Overlay Visibility</span>
                {layerVisible ? <Eye className="h-3.5 w-3.5 text-teal" /> : <EyeOff className="h-3.5 w-3.5 text-ink-muted" />}
              </button>

              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-surface-border bg-surface-muted px-3 py-2.5 text-xs font-medium text-navy hover:border-teal">
                <Upload className="h-3.5 w-3.5 text-teal" />
                <span>Inspect Local GIS File</span>
                <input
                  type="file"
                  accept=".geojson,.json,.kml,.kmz,.shp,.zip,.tif,.tiff"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <div className="mt-3 space-y-2 border-t border-surface-border pt-2.5">
                <input
                  type="url"
                  value={wmsUrl}
                  onChange={(e) => setWmsUrl(e.target.value)}
                  placeholder="OGC WMS Endpoint URL"
                  className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={wmsLayers}
                  onChange={(e) => setWmsLayers(e.target.value)}
                  placeholder="WMS Layer Name(s)"
                  className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
                />
              </div>
            </Card>
          </div>
        )}

        {/* Map & Details Column */}
        <div className={`space-y-6 ${isFullscreen ? 'col-span-1' : 'lg:col-span-3'}`}>
          <IndiaGisMap
            geojsonOverlay={activeGeoJsonOverlay}
            wmsUrl={wmsUrl.trim() || undefined}
            wmsLayers={wmsLayers.trim() || undefined}
            onMapClick={handleMapClick}
            markerCoords={markerCoords}
            resetSignal={resetSignal}
          />

          {/* Selected Boundary Info Panel */}
          {selectedBoundary ? (
            <Card className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-navy">{selectedBoundary.name}</h2>
                    <StatusBadge variant="navy">{formatLevelLabel(selectedBoundary.level)}</StatusBadge>
                    {selectedBoundary.is_verified && (
                      <StatusBadge variant="success">Verified Source</StatusBadge>
                    )}
                  </div>
                  {selectedBoundary.local_name && (
                    <p className="mt-0.5 text-xs text-ink-muted">Local Name: {selectedBoundary.local_name}</p>
                  )}
                </div>
                {selectedBoundary.source_url && (
                  <a
                    href={selectedBoundary.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-surface-border px-3 py-1.5 text-xs font-medium text-navy hover:border-teal hover:text-teal"
                  >
                    Official Source <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <dl className="mt-4 grid gap-3 border-t border-surface-border pt-4 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-ink-muted">Official Code</dt>
                  <dd className="font-mono font-medium text-navy">{selectedBoundary.official_code || 'Not available'}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">State / District</dt>
                  <dd className="font-medium text-navy">
                    {[selectedBoundary.state_name, selectedBoundary.district_name].filter(Boolean).join(' / ') || 'India'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Approx. Area</dt>
                  <dd className="font-mono font-medium text-navy">
                    {selectedBoundary.area_sq_km != null ? `${selectedBoundary.area_sq_km} sq km` : 'Not calculated'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">CRS / Projection</dt>
                  <dd className="font-mono text-navy">{selectedBoundary.crs || 'EPSG:4326'}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Source Organization</dt>
                  <dd className="text-navy">{selectedBoundary.source_name || 'Not specified'}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Licence & Attribution</dt>
                  <dd className="text-navy">{selectedBoundary.licence || 'Licence information not verified'}</dd>
                </div>
              </dl>
            </Card>
          ) : (
            <EmptyState
              title="No Administrative Boundary Selected"
              description={
                states.length === 0
                  ? 'No verified administrative boundaries are currently published in the catalogue. You can still inspect local GeoJSON/KML/SHP/GeoTIFF files, connect OGC WMS endpoints, or query coordinates.'
                  : 'Select a State, District, Sub-District, Block, or Village from the left panel or click the map to inspect verified boundary metadata and discover regional datasets.'
              }
            />
          )}

          {/* Selected Area Resources from Central Catalogue */}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
                <Database className="h-4 w-4 text-teal" /> Available GIS Resources for Selected Area
              </h2>
              <span className="text-xs text-ink-muted">{areaResourcesTotal} matching record(s)</span>
            </div>
            {areaResources.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">
                {selectedBoundary
                  ? `No verified catalogue datasets are currently tagged for ${selectedBoundary.name}.`
                  : 'Select an administrative area to discover matching toposheets, shapefiles, satellite imagery, and government documents.'}
              </p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {areaResources.map((res) => (
                  <Link
                    key={res.id}
                    href={`/resource/${res.id}`}
                    className="rounded-md border border-surface-border p-3 transition hover:border-teal"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-navy">{res.title}</span>
                      <StatusBadge variant="teal">{res.category}</StatusBadge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{res.description}</p>
                    <p className="mt-2 text-[11px] text-ink-muted">
                      Source: {res.source_agency || res.department || 'Verified Source'} · Format: {res.available_formats?.join(', ') || res.file_format}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {/* Local GIS File Inspection Summary */}
          {inspection && (
            <Card className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <Info className="h-4 w-4 text-teal" /> Inspected Local GIS File
              </h2>
              <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-ink-muted">Format</dt>
                  <dd className="font-medium text-navy">{inspection.format}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">CRS</dt>
                  <dd className="font-mono text-navy">{inspection.crs || 'Unknown'}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Features</dt>
                  <dd className="font-mono text-navy">{inspection.feature_count ?? 'N/A'}</dd>
                </div>
              </dl>
            </Card>
          )}

          {/* Verified Government Boundary Sources */}
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-navy">
              <ShieldCheck className="h-4 w-4 text-teal" /> Registered Government Data Sources
            </h2>
            {sources.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">No active government sources registered.</p>
            ) : (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {sources.map((src) => (
                  <div key={src.id} className="rounded border border-surface-border bg-surface-muted p-3 text-xs">
                    <p className="font-semibold text-navy">{src.name}</p>
                    <p className="text-ink-muted">{src.department}</p>
                    <a
                      href={src.portal_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-teal hover:underline"
                    >
                      Official Portal <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
