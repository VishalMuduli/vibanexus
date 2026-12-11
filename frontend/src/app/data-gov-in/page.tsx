'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Search, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DataGovInDatasetRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function DataGovInPublicPage() {
  const [datasets, setDatasets] = useState<DataGovInDatasetRecord[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [department, setDepartment] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, cats, depts] = await Promise.all([
        apiClient.dataGovIn.listDatasets({
          q: q.trim() || undefined,
          category: category || undefined,
          department: department || undefined,
          state: stateFilter.trim() || undefined,
          file_format: formatFilter || undefined,
          publication_year: yearFilter.trim() || undefined,
        }),
        apiClient.dataGovIn.listCategories(),
        apiClient.dataGovIn.listDepartments(),
      ]);
      setDatasets(res.items);
      setCategories(cats);
      setDepartments(depts);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load Government Open Data catalogue.');
    } finally {
      setLoading(false);
    }
  }, [q, category, department, stateFilter, formatFilter, yearFilter]);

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
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Government Open Data' }]} />
      </div>

      <div className="mb-6">
        <h1>Government Open Data</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
          Centralized open-government datasets curated, verified, and published from official Data.gov.in (Open Government Data Platform India) records.
        </p>
      </div>

      <Card className="mb-6 p-4">
        <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, ID, keyword..."
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Dataset Category"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Publishing Department"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            placeholder="State (e.g. Odisha)"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            aria-label="Data Format"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          >
            <option value="">All Formats</option>
            <option value="CSV">CSV</option>
            <option value="XLSX">XLSX</option>
            <option value="PDF">PDF</option>
            <option value="GEOJSON">GeoJSON</option>
            <option value="SHP">SHP</option>
            <option value="KML">KML</option>
            <option value="GEOTIFF">GeoTIFF</option>
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              placeholder="Year"
              className="w-20 rounded-md border border-surface-border px-2 py-2 text-xs"
            />
            <Button type="submit" size="sm" className="flex-1">
              <Search className="mr-1 h-3.5 w-3.5" /> Filter
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading verified Data.gov.in datasets...</p>
      ) : datasets.length === 0 ? (
        <EmptyState
          title="No Published Data.gov.in Datasets Yet"
          description="Only datasets manually registered, verified, and published by ViBa Nexus administrators appear here. No fabricated datasets or simulated counts are displayed."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {datasets.map((ds) => (
            <Card key={ds.dataset_id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <StatusBadge variant="teal">{ds.dataset_category}</StatusBadge>
                  <StatusBadge variant="success">
                    <ShieldCheck className="mr-1 h-3 w-3" /> Verified
                  </StatusBadge>
                </div>
                <h2 className="mt-2.5 text-base font-semibold text-navy">{ds.title}</h2>
                <p className="mt-1 text-xs font-medium text-teal">{ds.publishing_department}</p>
                <p className="mt-2 line-clamp-3 text-xs text-ink-muted">{ds.description}</p>
                <div className="mt-3 space-y-1 text-[11px] text-ink-muted">
                  <p>Format: {ds.file_format} · Coverage: {ds.geographic_coverage || ds.state || 'India'}</p>
                  <p>Licence: {ds.licence}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-surface-border pt-3 text-xs">
                <Link href={`/data-gov-in/${ds.dataset_id}`} className="font-medium text-navy hover:text-teal">
                  View Dataset & Preview
                </Link>
                <a
                  href={ds.official_dataset_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-teal hover:underline"
                >
                  Data.gov.in <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
