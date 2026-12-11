'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Layout, Plus, Printer } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { MapGalleryRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminMapGalleryPage() {
  const [maps, setMaps] = useState<MapGalleryRecord[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient.admin.maps
      .list(q.trim() || undefined)
      .then((res) => setMaps(res.items))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load maps.'));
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
          placeholder="Search maps..."
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/map-gallery/layouts" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Layout className="h-3.5 w-3.5 text-teal" /> Layout Composer
          </Link>
          <Link href="/admin/map-gallery/exports" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Printer className="h-3.5 w-3.5 text-teal" /> Exports
          </Link>
          <Link href="/admin/map-gallery/add" className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light">
            <Plus className="h-3.5 w-3.5" /> Add Map
          </Link>
        </div>
      </div>

      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      <DataTable
        data={maps}
        rowKey={(m) => m.map_id}
        emptyMessage="No gallery maps registered yet."
        columns={[
          {
            key: 'title',
            header: 'Map',
            render: (m) => (
              <Link href={`/admin/map-gallery/${m.map_id}`} className="font-semibold text-navy hover:text-teal-dark">
                {m.title}
              </Link>
            ),
          },
          { key: 'type', header: 'Type', render: (m) => m.map_type },
          {
            key: 'ver',
            header: 'Verification',
            render: (m) => (
              <StatusBadge variant={m.verification_status === 'verified' ? 'success' : 'warning'}>
                {m.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'pub',
            header: 'Status',
            render: (m) => (
              <StatusBadge variant={m.publication_status === 'published' ? 'teal' : 'neutral'}>
                {m.publication_status}
              </StatusBadge>
            ),
          },
          {
            key: 'edit',
            header: 'Actions',
            render: (m) => (
              <Link href={`/admin/map-gallery/${m.map_id}/edit`} className="text-xs font-medium text-teal-dark hover:underline">
                Edit
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
