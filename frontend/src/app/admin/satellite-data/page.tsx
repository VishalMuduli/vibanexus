'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Plus, RefreshCw, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SatelliteProductRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSatelliteDataPage() {
  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient.admin.satelliteData
      .list(q.trim() || undefined)
      .then((res) => setProducts(res.items))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load satellite products.'));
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
          placeholder="Search mission, sensor, product..."
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/satellite-data/sources" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Globe className="h-3.5 w-3.5 text-teal" /> Sources
          </Link>
          <Link href="/admin/satellite-data/connectors" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <RefreshCw className="h-3.5 w-3.5 text-teal" /> Connectors
          </Link>
          <Link href="/admin/satellite-data/import" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-3.5 w-3.5 text-teal" /> Import
          </Link>
          <Link href="/admin/satellite-data/add" className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light">
            <Plus className="h-3.5 w-3.5" /> Add Product
          </Link>
        </div>
      </div>

      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      <DataTable
        data={products}
        rowKey={(p) => p.resource_id}
        emptyMessage="No satellite products registered yet."
        columns={[
          {
            key: 'title',
            header: 'Product',
            render: (p) => (
              <Link href={`/admin/satellite-data/${p.resource_id}`} className="font-semibold text-navy hover:text-teal-dark">
                {p.title}
              </Link>
            ),
          },
          { key: 'mission', header: 'Mission / Sensor', render: (p) => [p.mission_name, p.sensor_name].filter(Boolean).join(' • ') || 'N/A' },
          { key: 'res', header: 'Resolution', render: (p) => p.spatial_resolution || 'N/A' },
          {
            key: 'ver',
            header: 'Verification',
            render: (p) => (
              <StatusBadge variant={p.verification_status === 'verified' ? 'success' : 'warning'}>
                {p.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'pub',
            header: 'Workflow',
            render: (p) => (
              <StatusBadge variant={p.resource_status === 'published' ? 'teal' : 'neutral'}>
                {p.resource_status}
              </StatusBadge>
            ),
          },
          {
            key: 'edit',
            header: 'Actions',
            render: (p) => (
              <Link href={`/admin/satellite-data/${p.resource_id}/edit`} className="text-xs font-medium text-teal-dark hover:underline">
                Edit
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
