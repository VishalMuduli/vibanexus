'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import { apiClient, ApiClientError, type AISearchResponse } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { INDIA_STATES_DISTRICTS, INDIA_STATE_LIST } from '@/lib/india-geography';
import type {
  CatalogueResource,
  ResourceSource,
  PaginationMeta,
  ResourceCategory,
  ResourceFormat,
} from '@/types';
import { SearchBar } from '@/components/search/SearchBar';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

const SEARCH_CATEGORIES: { value: ResourceCategory; label: string }[] = [
  { value: 'kml_kmz', label: 'KML / KMZ Files' },
  { value: 'shapefiles', label: 'Shapefiles' },
  { value: 'geojson', label: 'GeoJSON' },
  { value: 'geopackage', label: 'GeoPackage' },
  { value: 'dem', label: 'DEM Data' },
  { value: 'geotiff_raster', label: 'GeoTIFF / Raster Data' },
  { value: 'pdf_maps', label: 'PDF Maps' },
  { value: 'image_maps', label: 'PNG / JPG Maps' },
  { value: 'cad_dxf', label: 'CAD / DXF Files' },
  { value: 'coordinate_data', label: 'Coordinate Data' },
  { value: 'gis_reference', label: 'GIS Reference Files' },
  { value: 'gis_data', label: 'GIS Data' },
  { value: 'satellite_data', label: 'Satellite Data' },
  { value: 'map_services', label: 'Map Services' },
  { value: 'dem', label: 'Digital Elevation Models' },
  { value: 'administrative_boundaries', label: 'Administrative Boundaries' },
  { value: 'environmental_data', label: 'Environmental Data' },
  { value: 'infrastructure_data', label: 'Infrastructure Data' },
  { value: 'forest_land_use', label: 'Forest and Land Use Data' },
  { value: 'water_resources', label: 'Water Resources' },
];

const FORMAT_GROUPS = [
  { label: 'Vector', options: ['SHP', 'GEOJSON', 'KML', 'KMZ', 'GPKG'] },
  { label: 'Raster', options: ['TIFF', 'GEOTIFF', 'DEM', 'IMG', 'JPEG', 'PNG'] },
  { label: 'Documents', options: ['PDF', 'DOCX', 'XLSX', 'CSV'] },
  { label: 'Map Services', options: ['WMS', 'WMTS', 'WFS', 'XYZ_TILES'] },
];

export function AdvancedSearchClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [aiEnabled, setAiEnabled] = useState(searchParams.get('ai') === '1');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [state, setState] = useState(searchParams.get('state') || '');
  const [district, setDistrict] = useState(searchParams.get('district') || '');
  const [sourceId, setSourceId] = useState(searchParams.get('source') || '');
  const [format, setFormat] = useState((searchParams.get('format') || '').toUpperCase());
  const [licence, setLicence] = useState(searchParams.get('licence') || '');
  const [pubYear, setPubYear] = useState(searchParams.get('year') || '');
  const [sortBy, setSortBy] = useState<'relevance' | 'newest' | 'title'>(
    (searchParams.get('sort') as 'relevance' | 'newest' | 'title') || 'relevance'
  );
  const [cursor, setCursor] = useState<string | undefined>(undefined);

  const [sources, setSources] = useState<ResourceSource[]>([]);
  const [results, setResults] = useState<CatalogueResource[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [aiMeta, setAiMeta] = useState<AISearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const districtOptions = state ? INDIA_STATES_DISTRICTS[state] || [] : [];

  const syncUrl = useCallback(
    (overrides?: Record<string, string>) => {
      const sp = new URLSearchParams();
      const qVal = overrides?.q ?? query;
      const catVal = overrides?.category ?? category;
      const stVal = overrides?.state ?? state;
      const distVal = overrides?.district ?? district;
      const srcVal = overrides?.source ?? sourceId;
      const fmtVal = overrides?.format ?? format;
      const licVal = overrides?.licence ?? licence;
      const yrVal = overrides?.year ?? pubYear;
      const sortVal = overrides?.sort ?? sortBy;

      if (qVal.trim()) sp.set('q', qVal.trim());
      if (aiEnabled) sp.set('ai', '1');
      if (catVal) sp.set('category', catVal);
      if (stVal) sp.set('state', stVal);
      if (distVal) sp.set('district', distVal);
      if (srcVal) sp.set('source', srcVal);
      if (fmtVal) sp.set('format', fmtVal);
      if (licVal) sp.set('licence', licVal);
      if (yrVal) sp.set('year', yrVal);
      if (sortVal !== 'relevance') sp.set('sort', sortVal);

      const qs = sp.toString();
      router.replace(qs ? `/search?${qs}` : '/search', { scroll: false });
    },
    [aiEnabled, category, district, format, licence, pubYear, query, router, sortBy, sourceId, state]
  );

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAiMeta(null);

    try {
      if (aiEnabled && query.trim().length >= 2) {
        const aiRes = await apiClient.aiSearch(query.trim(), 20);
        setAiMeta(aiRes);
        setResults(aiRes.matching_resources);
        setMeta({
          page: 1,
          page_size: 20,
          total_items: aiRes.matching_resources.length,
          total_pages: 1,
        });
        setNextCursor(null);
      } else {
        const res = await apiClient.search({
          q: query.trim() || undefined,
          category: (category as ResourceCategory) || undefined,
          state: state || undefined,
          district: district || undefined,
          source_id: sourceId || undefined,
          format: (format as ResourceFormat) || undefined,
          licence: licence || undefined,
          publication_year: pubYear.trim() || undefined,
          sort_by: sortBy,
          page_size: 12,
          cursor,
        });
        setResults(res.items);
        setMeta(res.meta);
        setNextCursor(res.next_cursor || null);
      }

      if (user && query.trim().length >= 2) {
        apiClient.searchHistory
          .save({ search_query: query.trim(), category: category || undefined })
          .catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Search request failed.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [aiEnabled, category, cursor, district, format, licence, pubYear, query, sortBy, sourceId, state, user]);

  useEffect(() => {
    runSearch();
  }, [runSearch]);

  const clearAllFilters = () => {
    setQuery('');
    setCategory('');
    setState('');
    setDistrict('');
    setSourceId('');
    setFormat('');
    setLicence('');
    setPubYear('');
    setSortBy('relevance');
    setCursor(undefined);
    router.replace('/search', { scroll: false });
  };

  const activeChips: { label: string; onClear: () => void }[] = [];
  if (category) activeChips.push({ label: `Category: ${category}`, onClear: () => { setCategory(''); syncUrl({ category: '' }); } });
  if (state) activeChips.push({ label: `State: ${state}`, onClear: () => { setState(''); setDistrict(''); syncUrl({ state: '', district: '' }); } });
  if (district) activeChips.push({ label: `District: ${district}`, onClear: () => { setDistrict(''); syncUrl({ district: '' }); } });
  if (format) activeChips.push({ label: `Format: ${format}`, onClear: () => { setFormat(''); syncUrl({ format: '' }); } });
  if (licence) activeChips.push({ label: `Licence: ${licence}`, onClear: () => { setLicence(''); syncUrl({ licence: '' }); } });
  if (pubYear) activeChips.push({ label: `Year: ${pubYear}`, onClear: () => { setPubYear(''); syncUrl({ year: '' }); } });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Search' }]} />
      </div>

      <div className="mb-6">
        <h1>Search Geospatial Resources</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Search across verified private GIS datasets, vector layers, satellite products, and cartographic maps.
        </p>
      </div>

      <div className="mb-6">
        <SearchBar
          value={query}
          onChange={setQuery}
          onSubmit={(qVal) => {
            setCursor(undefined);
            syncUrl({ q: qVal });
          }}
          aiEnabled={aiEnabled}
          onToggleAi={() => setAiEnabled((prev) => !prev)}
        />
      </div>

      {/* AI Search Interpretation Banner */}
      {aiMeta ? (
        <Card className="mb-6 border-teal/40 bg-teal/5 p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold text-navy">
            <Sparkles className="h-4 w-4 text-teal" />
            AI Discovery Interpretation ({aiMeta.provider_used})
          </div>
          <p className="mt-1 text-xs text-ink">{aiMeta.explanation}</p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            {aiMeta.detected_category ? <StatusBadge variant="teal">Category: {aiMeta.detected_category}</StatusBadge> : null}
            {aiMeta.detected_location ? <StatusBadge variant="navy">Location: {aiMeta.detected_location}</StatusBadge> : null}
            {aiMeta.detected_formats.map((f) => (
              <StatusBadge key={f} variant="neutral">Format: {f}</StatusBadge>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Left Advanced Filters Panel */}
        <aside className="space-y-4 lg:col-span-1">
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy">Filters</h2>
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-dark hover:underline"
              >
                <RotateCcw className="h-3 w-3" /> Clear all
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">Category</label>
              <select
                value={category}
                onChange={(e) => { setCategory(e.target.value); setCursor(undefined); syncUrl({ category: e.target.value }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">All Categories</option>
                {SEARCH_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">State (India)</label>
              <select
                value={state}
                onChange={(e) => { setState(e.target.value); setDistrict(''); setCursor(undefined); syncUrl({ state: e.target.value, district: '' }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">All States / UTs</option>
                {INDIA_STATE_LIST.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">District</label>
              <select
                value={district}
                disabled={!state}
                onChange={(e) => { setDistrict(e.target.value); setCursor(undefined); syncUrl({ district: e.target.value }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs disabled:bg-surface-muted"
              >
                <option value="">{state ? 'All Districts' : 'Select a State first'}</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">File Format</label>
              <select
                value={format}
                onChange={(e) => { setFormat(e.target.value); setCursor(undefined); syncUrl({ format: e.target.value }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">All Formats</option>
                {FORMAT_GROUPS.map((grp) => (
                  <optgroup key={grp.label} label={grp.label}>
                    {grp.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">Publisher / Source</label>
              <select
                value={sourceId}
                onChange={(e) => { setSourceId(e.target.value); setCursor(undefined); syncUrl({ source: e.target.value }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">All Agencies</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">Licensing</label>
              <select
                value={licence}
                onChange={(e) => { setLicence(e.target.value); setCursor(undefined); syncUrl({ licence: e.target.value }); }}
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              >
                <option value="">Any Licence</option>
                <option value="open">Open Licence / GODL</option>
                <option value="attribution">Attribution Required</option>
                <option value="commercial">Commercial Use Permitted</option>
                <option value="unverified">Licence Not Verified</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">Publication Year</label>
              <input
                type="text"
                value={pubYear}
                onChange={(e) => { setPubYear(e.target.value); syncUrl({ year: e.target.value }); }}
                placeholder="e.g. 2024"
                className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
              />
            </div>
          </Card>
        </aside>

        {/* Results Column */}
        <div className="space-y-4 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-white px-4 py-3 text-sm">
            <span className="text-ink-muted">
              <strong className="text-navy">{meta?.total_items ?? 0}</strong> matching resource(s)
              {query ? ` for "${query}"` : ''}
            </span>
            <select
              value={sortBy}
              onChange={(e) => {
                const val = e.target.value as 'relevance' | 'newest' | 'title';
                setSortBy(val);
                syncUrl({ sort: val });
              }}
              aria-label="Sort results"
              className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy"
            >
              <option value="relevance">Sort: Relevance</option>
              <option value="newest">Sort: Newest</option>
              <option value="title">Sort: Title (A–Z)</option>
            </select>
          </div>

          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.onClear}
                  className="inline-flex items-center gap-1 rounded-full border border-teal/30 bg-teal/10 px-3 py-1 text-xs font-medium text-teal-dark"
                >
                  {chip.label} <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          ) : null}

          {error ? <ErrorMessage message={error} onRetry={runSearch} /> : null}

          {loading ? (
            <LoadingSkeleton count={6} />
          ) : results.length === 0 ? (
            <Card className="p-8 text-center">
              <h2 className="text-lg font-semibold text-navy">No matching resources found</h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-ink-muted">
                ViBa Nexus never displays fabricated results. Try broadening your geographic filters,
                switching file formats, or browsing our private GIS resource categories.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-light"
                >
                  Clear All Filters
                </button>
                <Link
                  href="/#sources"
                  className="rounded-md border border-surface-border bg-white px-4 py-2 text-xs font-medium text-navy hover:border-teal"
                >
                  Browse Official Source Directory
                </Link>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {results.map((item) => (
                  <ResourceCard key={item.id} resource={item} />
                ))}
              </div>
              {nextCursor ? (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setCursor(nextCursor)}
                    className="rounded-md border border-surface-border bg-white px-4 py-2 text-xs font-medium text-navy hover:border-teal"
                  >
                    Load Next Page
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
