'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { List, Map as MapIcon, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATES_DISTRICTS, INDIA_STATE_LIST } from '@/lib/india-geography';
import type { PaginationMeta, ToposheetRecord } from '@/types';
import { ToposheetFootprintMap } from './ToposheetFootprintMap';
import { ToposheetCard } from './ToposheetCard';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

export function ToposheetsLibraryClient() {
  const [q, setQ] = useState('');
  const [scale, setScale] = useState('');
  const [mapSeries, setMapSeries] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lonInput, setLonInput] = useState('');
  const [viewMode, setViewMode] = useState<'split' | 'list' | 'map'>('split');
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const [sheets, setSheets] = useState<ToposheetRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const districtOptions = state ? INDIA_STATES_DISTRICTS[state] || [] : [];

  const fetchSheets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const hasCoords = latInput.trim() !== '' || lonInput.trim() !== '';
      if (hasCoords && (latInput.trim() === '' || lonInput.trim() === '')) {
        setError('Please enter both Latitude and Longitude for coordinate search.');
        setLoading(false);
        return;
      }

      const res = await apiClient.toposheets.search({
        q: q.trim() || undefined,
        scale: scale || undefined,
        map_series: mapSeries || undefined,
        state: state || undefined,
        district: district || undefined,
        lat: latInput.trim() ? Number(latInput.trim()) : undefined,
        lon: lonInput.trim() ? Number(lonInput.trim()) : undefined,
        page,
        page_size: 12,
      });
      setSheets(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query Toposheet Library.');
      setSheets([]);
    } finally {
      setLoading(false);
    }
  }, [district, latInput, lonInput, mapSeries, page, q, scale, state]);

  useEffect(() => {
    fetchSheets();
  }, [fetchSheets]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Toposheet Library' }]} />
      </div>

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1>Toposheet Library</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            Discover Survey of India and authorized topographical map sheets by sheet number,
            location, scale, series, or geographic coordinates.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-surface-border bg-white p-1">
          {(['split', 'list', 'map'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-xs font-medium capitalize ${
                viewMode === mode ? 'bg-navy text-white' : 'text-ink-muted hover:text-navy'
              }`}
            >
              {mode === 'map' ? <MapIcon className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <Card className="mb-6 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            fetchSheets();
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
                placeholder="Search by sheet number (e.g. 73C/1), sheet name, or place..."
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-9 pr-3 text-sm focus:border-teal focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search Sheets
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <select
              value={scale}
              onChange={(e) => { setScale(e.target.value); setPage(1); }}
              aria-label="Scale"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Scales</option>
              <option value="1:50,000">1:50,000</option>
              <option value="1:25,000">1:25,000</option>
              <option value="1:250,000">1:250,000</option>
            </select>

            <select
              value={mapSeries}
              onChange={(e) => { setMapSeries(e.target.value); setPage(1); }}
              aria-label="Series"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Series</option>
              <option value="Open Series Map">Open Series Map (OSM)</option>
              <option value="Defence Series">Defence Series</option>
            </select>

            <select
              value={state}
              onChange={(e) => { setState(e.target.value); setDistrict(''); setPage(1); }}
              aria-label="State"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All States</option>
              {INDIA_STATE_LIST.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>

            <select
              value={district}
              disabled={!state}
              onChange={(e) => { setDistrict(e.target.value); setPage(1); }}
              aria-label="District"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs disabled:bg-surface-muted"
            >
              <option value="">All Districts</option>
              {districtOptions.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <input
              type="text"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              placeholder="Latitude (e.g. 22.10)"
              aria-label="Latitude decimal degrees"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <input
              type="text"
              value={lonInput}
              onChange={(e) => setLonInput(e.target.value)}
              placeholder="Longitude (e.g. 84.10)"
              aria-label="Longitude decimal degrees"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
          </div>
        </form>
      </Card>

      {error ? (
        <div className="mb-6">
          <ErrorMessage message={error} onRetry={fetchSheets} />
        </div>
      ) : null}

      {viewMode !== 'list' ? (
        <div className="mb-6">
          <ToposheetFootprintMap
            sheets={sheets}
            selectedSheetId={selectedSheetId}
            onSelectSheet={(s) => setSelectedSheetId(s.sheet_id)}
            onMapClickCoords={(lat, lon) => {
              setLatInput(String(lat));
              setLonInput(String(lon));
              setPage(1);
            }}
          />
        </div>
      ) : null}

      {viewMode !== 'map' ? (
        loading ? (
          <LoadingSkeleton count={3} />
        ) : sheets.length === 0 ? (
          <EmptyState
            title="No verified toposheet records available"
            description="No authorized Survey of India or topographic sheet index records are currently published for this query. Administrators can import verified sheet indexes via the Admin Console."
            action={
              <Link
                href="/admin/toposheets/import"
                className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
              >
                Import Sheet Index (Admin)
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sheets.map((s) => (
                <ToposheetCard
                  key={s.sheet_id}
                  sheet={s}
                  onViewFootprint={(sheet) => setSelectedSheetId(sheet.sheet_id)}
                />
              ))}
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
        )
      ) : null}
    </div>
  );
}
