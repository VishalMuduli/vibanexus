'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, Eye, List, Map as MapIcon, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATES_DISTRICTS, INDIA_STATE_LIST } from '@/lib/india-geography';
import type { GISDatasetRecord, GovernmentSource, PaginationMeta } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

const GIS_CATEGORIES = [
  'Vector Data',
  'Raster Data',
  'Administrative Boundaries',
  'Natural Resource Data',
  'Infrastructure and Planning',
  'Environment and Protected Areas',
];

const GIS_FORMATS = [
  'SHP',
  'GEOJSON',
  'GPKG',
  'KML',
  'KMZ',
  'GML',
  'GEOTIFF',
  'TIFF',
  'IMG',
  'DEM',
  'COG',
  'WMS',
  'WMTS',
  'WFS',
];

export function GisDataLibraryClient() {
  const [q, setQ] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [fileFormat, setFileFormat] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [epsgCode, setEpsgCode] = useState('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'title' | 'publication_date'>('updated_at');
  const [showMap, setShowMap] = useState(false);
  const [previewGeojson, setPreviewGeojson] = useState<Record<string, unknown> | null>(null);
  const [page, setPage] = useState(1);

  const [datasets, setDatasets] = useState<GISDatasetRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const districtOptions = state ? INDIA_STATES_DISTRICTS[state] || [] : [];

  const fetchDatasets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.gisData.search({
        q: q.trim() || undefined,
        subcategory: subcategory || undefined,
        file_format: fileFormat || undefined,
        state: state || undefined,
        district: district || undefined,
        source_id: sourceId || undefined,
        epsg_code: epsgCode.trim() || undefined,
        sort_by: sortBy,
        page,
        page_size: 12,
      });
      setDatasets(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query GIS Data Library.');
      setDatasets([]);
    } finally {
      setLoading(false);
    }
  }, [district, epsgCode, fileFormat, page, q, sortBy, sourceId, state, subcategory]);

  useEffect(() => {
    fetchDatasets();
  }, [fetchDatasets]);

  const handlePreview = async (ds: GISDatasetRecord) => {
    try {
      const prev = await apiClient.gisData.preview(ds.resource_id);
      if (prev.preview_geojson) {
        setPreviewGeojson(prev.preview_geojson);
        setShowMap(true);
      }
    } catch {
      // Preview unavailable
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'GIS Data Library' }]} />
      </div>

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1>GIS Data Library</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Discover verified vector, raster, DEM, and OGC geospatial datasets from official
            government portals — with full CRS, format, and licence transparency.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMap((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3.5 py-2 text-xs font-medium text-navy hover:border-teal"
        >
          {showMap ? <List className="h-3.5 w-3.5" /> : <MapIcon className="h-3.5 w-3.5 text-teal" />}
          {showMap ? 'Hide Map Preview' : 'Show Map Preview'}
        </button>
      </div>

      {/* Category Pills */}
      <div className="mb-5 flex flex-wrap gap-1.5">
        {GIS_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setSubcategory(subcategory === cat ? '' : cat);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              subcategory === cat
                ? 'border-teal bg-teal text-white'
                : 'border-surface-border bg-white text-ink hover:border-teal hover:text-teal-dark'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Search & Filter Panel */}
      <Card className="mb-6 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            fetchDatasets();
          }}
          className="space-y-3"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search GIS datasets, boundaries, DEMs, rivers, or EPSG codes..."
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-9 pr-3 text-sm focus:border-teal focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search GIS Data
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <select
              value={fileFormat}
              onChange={(e) => { setFileFormat(e.target.value); setPage(1); }}
              aria-label="Format"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Formats</option>
              {GIS_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>

            <select
              value={state}
              onChange={(e) => { setState(e.target.value); setDistrict(''); setPage(1); }}
              aria-label="State"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All States</option>
              {INDIA_STATE_LIST.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>

            <select
              value={district}
              disabled={!state}
              onChange={(e) => { setDistrict(e.target.value); setPage(1); }}
              aria-label="District"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs disabled:bg-surface-muted"
            >
              <option value="">All Districts</option>
              {districtOptions.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>

            <select
              value={sourceId}
              onChange={(e) => { setSourceId(e.target.value); setPage(1); }}
              aria-label="Source"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Agencies</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>

            <input
              type="text"
              value={epsgCode}
              onChange={(e) => { setEpsgCode(e.target.value); setPage(1); }}
              placeholder="CRS / EPSG (e.g. 4326)"
              aria-label="CRS or EPSG code"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'title' | 'publication_date')}
              aria-label="Sort"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="updated_at">Latest Update</option>
              <option value="title">Title (A–Z)</option>
              <option value="publication_date">Publication Date</option>
            </select>
          </div>
        </form>
      </Card>

      {showMap ? (
        <div className="mb-6">
          <IndiaGisMap geojsonOverlay={previewGeojson} />
        </div>
      ) : null}

      {error ? (
        <div className="mb-6"><ErrorMessage message={error} onRetry={fetchDatasets} /></div>
      ) : null}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : datasets.length === 0 ? (
        <EmptyState
          title="No verified GIS datasets are currently available in this category"
          description="ViBa Nexus strictly displays only verified, authorized datasets. Records will appear here once verified government sources are connected or authorized datasets are published."
          action={
            <Link
              href="/admin/gis-data"
              className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Manage GIS Data (Admin)
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {datasets.map((ds) => {
              const canDownload =
                ds.download_available &&
                Boolean(ds.authorized_download_url) &&
                ds.access_type !== 'restricted';

              return (
                <Card key={ds.resource_id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1.5">
                        <StatusBadge variant="navy">{ds.file_format}</StatusBadge>
                        <StatusBadge variant="teal">{ds.dataset_type}</StatusBadge>
                      </div>
                      <StatusBadge variant={ds.availability_status === 'available' ? 'success' : 'neutral'}>
                        {ds.availability_status}
                      </StatusBadge>
                    </div>
                    <Link href={`/resource/${ds.resource_id}`} className="mt-3 block">
                      <h3 className="text-base font-semibold text-navy hover:text-teal-dark">{ds.title}</h3>
                    </Link>
                    <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted">{ds.description}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-muted">
                      <span>CRS: {ds.epsg_code || ds.crs || 'Not available'}</span>
                      <span>{[ds.district, ds.state].filter(Boolean).join(', ') || 'India'}</span>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-surface-border pt-3">
                    <p className="truncate text-[11px] text-ink-muted" title={ds.licence}>
                      {ds.source_agency} • {ds.licence}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        href={`/resource/${ds.resource_id}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                      >
                        <Eye className="h-3.5 w-3.5" /> Details
                      </Link>
                      {ds.preview_available ? (
                        <button
                          type="button"
                          onClick={() => handlePreview(ds)}
                          className="rounded-md border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                        >
                          Preview
                        </button>
                      ) : null}
                      {canDownload && ds.authorized_download_url ? (
                        <a
                          href={ds.authorized_download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-teal px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      ) : (
                        <a
                          href={ds.original_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.total_pages}
              totalItems={meta.total_items}
              onPageChange={setPage}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
