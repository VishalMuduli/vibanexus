'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Search, ShieldCheck, Trees } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ForestEnvDatasetRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function ForestEnvironmentPublicPage() {
  const [datasets, setDatasets] = useState<ForestEnvDatasetRecord[]>([]);
  const [categories, setCategories] = useState<{ key: string; label: string }[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, cats] = await Promise.all([
        apiClient.forestEnvironment.listDatasets({
          q: q.trim() || undefined,
          environment_category: category || undefined,
          state: stateFilter.trim() || undefined,
          district: districtFilter.trim() || undefined,
          file_format: formatFilter || undefined,
          reference_year: yearFilter.trim() || undefined,
        }),
        apiClient.forestEnvironment.listCategories(),
      ]);
      setDatasets(res.items);
      setCategories(cats);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load Forest & Environment library.');
    } finally {
      setLoading(false);
    }
  }, [q, category, stateFilter, districtFilter, formatFilter, yearFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void load();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Forest & Environment' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1>Forest and Environment Data Library</h1>
          <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
            Centralized discovery for verified forest boundaries, forest cover, land use/land cover (LULC), protected areas, wildlife corridors, wetlands, and environmental datasets across India.
          </p>
        </div>
        <Button
          variant={stateFilter.toLowerCase() === 'odisha' ? 'primary' : 'outline'}
          size="sm"
          onClick={() => setStateFilter((s) => (s.toLowerCase() === 'odisha' ? '' : 'Odisha'))}
        >
          <Trees className="mr-1.5 h-3.5 w-3.5" />
          {stateFilter.toLowerCase() === 'odisha' ? 'Showing Odisha Focus' : 'Odisha Forest & Environment'}
        </Button>
      </div>

      {/* Category Pills */}
      {categories.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('')}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              category === '' ? 'border-teal bg-teal text-white' : 'border-surface-border bg-white text-navy hover:border-teal'
            }`}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                category === c.key ? 'border-teal bg-teal text-white' : 'border-surface-border bg-white text-navy hover:border-teal'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      <Card className="mb-6 p-4">
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Forest, division, range, park..."
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            placeholder="State (e.g. Odisha)"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder="District (e.g. Sundargarh)"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            aria-label="Format"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          >
            <option value="">All Formats</option>
            <option value="GEOJSON">GeoJSON</option>
            <option value="SHP">SHP</option>
            <option value="KML">KML</option>
            <option value="KMZ">KMZ</option>
            <option value="GPKG">GeoPackage</option>
            <option value="GEOTIFF">GeoTIFF</option>
            <option value="CSV">CSV</option>
            <option value="PDF">PDF</option>
          </select>
          <input
            type="text"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            placeholder="Ref Year"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <Button type="submit" size="sm">
            <Search className="mr-1.5 h-3.5 w-3.5" /> Search
          </Button>
        </form>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading verified Forest & Environment datasets...</p>
      ) : datasets.length === 0 ? (
        <EmptyState
          title="No Published Forest & Environment Datasets Yet"
          description="Only administrator-verified and published datasets appear here. No fabricated forest boundaries, protected areas, or environmental statistics are displayed."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {datasets.map((ds) => (
            <Card key={ds.resource_id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <StatusBadge variant="teal">{ds.environment_category_label}</StatusBadge>
                  <StatusBadge variant="success">
                    <ShieldCheck className="mr-1 h-3 w-3" /> Verified
                  </StatusBadge>
                </div>
                <h2 className="mt-2.5 text-base font-semibold text-navy">{ds.title}</h2>
                <p className="mt-1 text-xs font-medium text-teal">{ds.department}</p>
                <p className="mt-2 line-clamp-3 text-xs text-ink-muted">{ds.description}</p>
                <div className="mt-3 space-y-1 text-[11px] text-ink-muted">
                  <p>
                    Location: {[ds.forest_division, ds.district, ds.state].filter(Boolean).join(', ') || ds.geographic_coverage || 'India'}
                  </p>
                  <p>Format: {ds.file_format} {ds.reference_year ? `· Year: ${ds.reference_year}` : ''}</p>
                  <p>Licence: {ds.licence}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-surface-border pt-3 text-xs">
                <Link href={`/forest-environment/${ds.resource_id}`} className="font-medium text-navy hover:text-teal">
                  Inspect & Map Preview
                </Link>
                <a
                  href={ds.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-teal hover:underline"
                >
                  Official Source <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
