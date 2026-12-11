'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, Eye, Layers, List, Map as MapIcon, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATE_LIST } from '@/lib/india-geography';
import type { GovernmentSource, MapGalleryRecord, PaginationMeta } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

const MAP_CATEGORIES = [
  { id: 'administrative', name: 'Administrative Maps' },
  { id: 'infrastructure', name: 'Infrastructure Maps' },
  { id: 'forest_environment', name: 'Forest & Environment' },
  { id: 'satellite_rs', name: 'Satellite & Remote Sensing' },
  { id: 'topographic', name: 'Topographic Maps' },
  { id: 'water_natural', name: 'Water & Natural Resources' },
  { id: 'project_planning', name: 'Project & Planning' },
];

export function MapGalleryClient() {
  const [q, setQ] = useState('');
  const [mapCategory, setMapCategory] = useState('');
  const [state, setState] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'publication_date' | 'title'>('updated_at');
  const [showMap, setShowMap] = useState(false);
  const [previewGeojson, setPreviewGeojson] = useState<Record<string, unknown> | null>(null);
  const [page, setPage] = useState(1);

  const [maps, setMaps] = useState<MapGalleryRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const fetchMaps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.maps.list({
        q: q.trim() || undefined,
        map_category: mapCategory || undefined,
        state: state || undefined,
        source_id: sourceId || undefined,
        sort_by: sortBy,
        page,
        page_size: 12,
      });
      setMaps(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query Map Gallery.');
      setMaps([]);
    } finally {
      setLoading(false);
    }
  }, [mapCategory, page, q, sortBy, sourceId, state]);

  useEffect(() => {
    fetchMaps();
  }, [fetchMaps]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Map Gallery' }]} />
      </div>

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1>Map Gallery</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Explore verified interactive maps, thematic maps, administrative atlases, and GIS map
            layouts built from authorized geospatial resources.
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

      <div className="mb-5 flex flex-wrap gap-1.5">
        {MAP_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setMapCategory(mapCategory === cat.id ? '' : cat.id);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              mapCategory === cat.id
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
            fetchMaps();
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
                placeholder="Search maps by title, theme, state, district, or source..."
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-9 pr-3 text-sm focus:border-teal focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search Maps
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <select
              value={state}
              onChange={(e) => { setState(e.target.value); setPage(1); }}
              aria-label="State"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All States / India</option>
              {INDIA_STATE_LIST.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
            <select
              value={sourceId}
              onChange={(e) => { setSourceId(e.target.value); setPage(1); }}
              aria-label="Source"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Sources</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'publication_date' | 'title')}
              aria-label="Sort"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="updated_at">Latest Update</option>
              <option value="publication_date">Publication Date</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </div>
        </form>
      </Card>

      {showMap ? (
        <div className="mb-6">
          <IndiaGisMap geojsonOverlay={previewGeojson} />
        </div>
      ) : null}

      {error ? <div className="mb-6"><ErrorMessage message={error} onRetry={fetchMaps} /></div> : null}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : maps.length === 0 ? (
        <EmptyState
          title="No verified maps are currently available"
          description="Maps will appear here once authorized source layers or verified map outputs are published by administrators."
          action={
            <Link
              href="/admin/map-gallery"
              className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Manage Map Gallery (Admin)
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {maps.map((m) => {
              const canDownload =
                m.download_available &&
                Boolean(m.authorized_download_url) &&
                m.access_type !== 'restricted';

              return (
                <Card key={m.map_id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge variant="navy">{m.map_type}</StatusBadge>
                      <StatusBadge variant="teal">{m.available_formats.join(', ')}</StatusBadge>
                    </div>
                    <Link href={`/map-gallery/${m.map_id}`} className="mt-3 block">
                      <h3 className="text-base font-semibold text-navy hover:text-teal-dark">{m.title}</h3>
                    </Link>
                    <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted">{m.description}</p>
                    <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-muted">
                      <Layers className="h-3 w-3 text-teal" />
                      <span>{m.layers.length} layer(s) • {[m.district, m.state].filter(Boolean).join(', ') || 'India'}</span>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-surface-border pt-3">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/map-gallery/${m.map_id}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                      >
                        <Eye className="h-3.5 w-3.5" /> View Map
                      </Link>
                      {m.preview_geojson ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewGeojson(m.preview_geojson || null);
                            setShowMap(true);
                          }}
                          className="rounded-md border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                        >
                          Preview
                        </button>
                      ) : null}
                      {canDownload && m.authorized_download_url ? (
                        <a
                          href={m.authorized_download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-teal px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      ) : (
                        <a
                          href={m.official_source_url}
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
