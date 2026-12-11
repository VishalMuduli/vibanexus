'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Plus, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ToposheetRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminToposheetsPage() {
  const [sheets, setSheets] = useState<ToposheetRecord[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient.admin.toposheets
      .list(q.trim() || undefined)
      .then((res) => setSheets(res.items))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Failed to load toposheets.'));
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
          placeholder="Search sheet number, name, state..."
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/toposheets/sources"
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal"
          >
            <Globe className="h-3.5 w-3.5 text-teal" /> SOI Sources
          </Link>
          <Link
            href="/admin/toposheets/import"
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal"
          >
            <Upload className="h-3.5 w-3.5 text-teal" /> Import Index
          </Link>
          <Link
            href="/admin/toposheets/add"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light"
          >
            <Plus className="h-3.5 w-3.5" /> Add Toposheet
          </Link>
        </div>
      </div>

      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      <DataTable
        data={sheets}
        rowKey={(s) => s.sheet_id}
        emptyMessage="No toposheet records in index yet."
        columns={[
          {
            key: 'number',
            header: 'Sheet Number',
            render: (s) => (
              <Link href={`/admin/toposheets/${s.sheet_id}`} className="font-semibold text-navy hover:text-teal-dark">
                {s.sheet_number}
              </Link>
            ),
          },
          { key: 'scale', header: 'Scale', render: (s) => s.scale || 'N/A' },
          { key: 'loc', header: 'State / District', render: (s) => [s.district, s.state].filter(Boolean).join(', ') || 'N/A' },
          {
            key: 'ver',
            header: 'Verification',
            render: (s) => (
              <StatusBadge variant={s.verification_status === 'verified' ? 'success' : 'warning'}>
                {s.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'pub',
            header: 'Workflow',
            render: (s) => (
              <StatusBadge variant={s.resource_status === 'published' ? 'teal' : 'neutral'}>
                {s.resource_status}
              </StatusBadge>
            ),
          },
          {
            key: 'edit',
            header: 'Actions',
            render: (s) => (
              <Link href={`/admin/toposheets/${s.sheet_id}/edit`} className="text-xs font-medium text-teal-dark hover:underline">
                Edit
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
