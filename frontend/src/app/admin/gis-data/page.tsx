'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Plus, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GISDatasetRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminGisDataPage() {
  const [datasets, setDatasets] = useState<GISDatasetRecord[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient.admin.gisData
      .list(q.trim() || undefined)
      .then((res) => setDatasets(res.items))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load GIS datasets.'));
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search GIS datasets..."
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/gis-data/sources" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Globe className="h-3.5 w-3.5 text-teal" /> GIS Sources
          </Link>
          <Link href="/admin/gis-data/import" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-3.5 w-3.5 text-teal" /> Import Metadata
          </Link>
          <Link href="/admin/gis-data/add" className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light">
            <Plus className="h-3.5 w-3.5" /> Add GIS Dataset
          </Link>
        </div>
      </div>

      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      <DataTable
        data={datasets}
        rowKey={(d) => d.resource_id}
        emptyMessage="No GIS datasets registered yet."
        columns={[
          {
            key: 'title',
            header: 'Dataset',
            render: (d) => (
              <Link href={`/admin/gis-data/${d.resource_id}`} className="font-semibold text-navy hover:text-teal-dark">
                {d.title}
              </Link>
            ),
          },
          { key: 'format', header: 'Format', render: (d) => <StatusBadge variant="navy">{d.file_format}</StatusBadge> },
          { key: 'crs', header: 'CRS / EPSG', render: (d) => d.epsg_code || d.crs || 'N/A' },
          {
            key: 'ver',
            header: 'Verification',
            render: (d) => (
              <StatusBadge variant={d.verification_status === 'verified' ? 'success' : 'warning'}>
                {d.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'pub',
            header: 'Workflow',
            render: (d) => (
              <StatusBadge variant={d.resource_status === 'published' ? 'teal' : 'neutral'}>
                {d.resource_status}
              </StatusBadge>
            ),
          },
          {
            key: 'edit',
            header: 'Actions',
            render: (d) => (
              <Link href={`/admin/gis-data/${d.resource_id}/edit`} className="text-xs font-medium text-teal-dark hover:underline">
                Edit
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
