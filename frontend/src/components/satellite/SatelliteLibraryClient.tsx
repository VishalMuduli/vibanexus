'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Download, ExternalLink, Eye, List, Map as MapIcon, Satellite, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATE_LIST } from '@/lib/india-geography';
import type { GovernmentSource, PaginationMeta, SatelliteProductRecord } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

const SAT_CATEGORIES = [
  { id: 'optical', name: 'Optical Satellite Imagery' },
  { id: 'radar', name: 'Radar Satellite Data (SAR)' },
  { id: 'land_environment', name: 'Land & Environment' },
  { id: 'elevation', name: 'Elevation & Terrain (DEM)' },
  { id: 'thematic_derived', name: 'Thematic & Derived (NDVI/NDWI)' },
];

export function SatelliteLibraryClient() {
  const [q, setQ] = useState('');
  const [productCategory, setProductCategory] = useState('');
  const [missionName, setMissionName] = useState('');
  const [sensorName, setSensorName] = useState('');
  const [state, setState] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'acquisition_date' | 'publication_date' | 'title'>('updated_at');
  const [showMap, setShowMap] = useState(false);
  const [selectedFootprint, setSelectedFootprint] = useState<Record<string, unknown> | null>(null);
  const [page, setPage] = useState(1);

  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.satelliteData.search({
        q: q.trim() || undefined,
        product_category: productCategory || undefined,
        mission_name: missionName.trim() || undefined,
        sensor_name: sensorName.trim() || undefined,
        state: state || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        source_id: sourceId || undefined,
        sort_by: sortBy,
        page,
        page_size: 12,
      });
      setProducts(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query Satellite Data Library.');
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [endDate, missionName, page, productCategory, q, sensorName, sortBy, sourceId, startDate, state]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Satellite Data Library' }]} />
      </div>

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1>Satellite Data Library</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Discover verified satellite imagery, remote sensing products, DEMs, and ISRO Bhuvan
            Earth observation resources across India.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMap((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3.5 py-2 text-xs font-medium text-navy hover:border-teal"
        >
          {showMap ? <List className="h-3.5 w-3.5" /> : <MapIcon className="h-3.5 w-3.5 text-teal" />}
          {showMap ? 'Hide Map Viewer' : 'Show Map Viewer'}
        </button>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5">
        {SAT_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setProductCategory(productCategory === cat.id ? '' : cat.id);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              productCategory === cat.id
                ? 'border-teal bg-teal text-white'
                : 'border-surface-border bg-white text-ink hover:border-teal hover:text-teal-dark'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      <Card className="mb-6 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            fetchProducts();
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
                placeholder="Search mission, sensor, scene ID, LULC, or satellite product..."
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-9 pr-3 text-sm focus:border-teal focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search Satellite Data
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="text"
              value={missionName}
              onChange={(e) => { setMissionName(e.target.value); setPage(1); }}
              placeholder="Mission (e.g. Cartosat)"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <input
              type="text"
              value={sensorName}
              onChange={(e) => { setSensorName(e.target.value); setPage(1); }}
              placeholder="Sensor (e.g. LISS-IV)"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <select
              value={state}
              onChange={(e) => { setState(e.target.value); setPage(1); }}
              aria-label="State"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All States / India</option>
              {INDIA_STATE_LIST.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
              aria-label="Acquisition start date"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
              aria-label="Acquisition end date"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'acquisition_date' | 'publication_date' | 'title')}
              aria-label="Sort"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="updated_at">Latest Update</option>
              <option value="acquisition_date">Acquisition Date</option>
              <option value="publication_date">Publication Date</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={sourceId}
              onChange={(e) => { setSourceId(e.target.value); setPage(1); }}
              aria-label="Source Organization"
              className="rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Source Organizations</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </form>
      </Card>

      {showMap ? (
        <div className="mb-6">
          <IndiaGisMap geojsonOverlay={selectedFootprint} />
        </div>
      ) : null}

      {error ? <div className="mb-6"><ErrorMessage message={error} onRetry={fetchProducts} /></div> : null}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : products.length === 0 ? (
        <EmptyState
          title="No verified satellite products are currently available"
          description="ViBa Nexus never fabricates satellite scenes or imagery footprints. Products will appear here once verified sources (such as ISRO Bhuvan) are connected or authorized metadata is imported."
          action={
            <Link
              href="/admin/satellite-data"
              className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Manage Satellite Data (Admin)
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((prod) => {
              const canDownload =
                prod.download_available &&
                Boolean(prod.authorized_download_url) &&
                prod.access_type !== 'restricted';

              return (
                <Card key={prod.resource_id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1.5">
                        <StatusBadge variant="navy">{prod.file_format}</StatusBadge>
                        {prod.spatial_resolution ? (
                          <StatusBadge variant="teal">{prod.spatial_resolution}</StatusBadge>
                        ) : null}
                      </div>
                      <StatusBadge variant={prod.availability_status === 'available' ? 'success' : 'neutral'}>
                        {prod.availability_status}
                      </StatusBadge>
                    </div>
                    <Link href={`/satellite-data/${prod.resource_id}`} className="mt-3 block">
                      <h3 className="text-base font-semibold text-navy hover:text-teal-dark">{prod.title}</h3>
                    </Link>
                    <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted">{prod.description}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <Satellite className="h-3 w-3 text-teal" />
                        {[prod.mission_name, prod.sensor_name].filter(Boolean).join(' • ') || prod.source_agency}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {prod.acquisition_date || 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-surface-border pt-3">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/satellite-data/${prod.resource_id}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                      >
                        <Eye className="h-3.5 w-3.5" /> Details
                      </Link>
                      {prod.footprint_geojson ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFootprint(prod.footprint_geojson || null);
                            setShowMap(true);
                          }}
                          className="rounded-md border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                        >
                          Footprint
                        </button>
                      ) : null}
                      {canDownload && prod.authorized_download_url ? (
                        <a
                          href={prod.authorized_download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-teal px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      ) : (
                        <a
                          href={prod.official_source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
                        >
                          Official Source <ExternalLink className="h-3 w-3" />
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
