
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, ResourceStatus } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminResourcesPage() {
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<CatalogueResource | null>(null);

  const loadResources = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.admin.listResources({
        q: query.trim() || undefined,
        resource_status: (statusFilter as ResourceStatus) || undefined,
        page: 1,
        page_size: 50,
      });
      setResources(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load admin resources.');
    }
  }, [query, statusFilter]);

  useEffect(() => {
    loadResources();
  }, [loadResources]);

  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await apiClient.admin.archiveResource(archiveTarget.id);
      setArchiveTarget(null);
      loadResources();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to archive resource.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search catalogue..."
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by workflow status"
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="verified">Verified</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <Link
          href="/admin/resources/add"
          className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
        >
          <Plus className="h-4 w-4" /> Add Resource
        </Link>
      </div>

      {error ? <ErrorMessage message={error} onRetry={loadResources} /> : null}

      <DataTable
        data={resources}
        rowKey={(r) => r.id}
        emptyMessage="No catalogue resources found."
        columns={[
          {
            key: 'title',
            header: 'Resource',
            render: (r) => (
              <Link href={`/admin/resources/${r.id}`} className="font-medium text-navy hover:text-teal-dark">
                {r.title}
              </Link>
            ),
          },
          { key: 'agency', header: 'Source', render: (r) => r.source_agency },
          { key: 'format', header: 'Format', render: (r) => <StatusBadge variant="navy">{r.file_format}</StatusBadge> },
          {
            key: 'verification',
            header: 'Verification',
            render: (r) => (
              <StatusBadge variant={r.verification_status === 'verified' ? 'success' : 'warning'}>
                {r.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'status',
            header: 'Workflow',
            render: (r) => (
              <StatusBadge variant={r.resource_status === 'published' ? 'teal' : 'neutral'}>
                {r.resource_status}
              </StatusBadge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-2 text-xs font-medium">
                <Link href={`/admin/resources/${r.id}/edit`} className="text-teal-dark hover:underline">
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => setArchiveTarget(r)}
                  className="text-rose-600 hover:underline"
                >
                  Archive
                </button>
              </div>
            ),
          },
        ]}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Resource"
        description={`Archive "${archiveTarget?.title}"? Archived resources are removed from public visibility while preserving historical records.`}
        confirmLabel="Archive"
        danger
        onConfirm={handleArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
