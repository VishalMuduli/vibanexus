'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, ResourceStatus } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export function ResourceStatusListView({
  title,
  description,
  statusFilter,
}: {
  title: string;
  description: string;
  statusFilter: ResourceStatus;
}) {
  const [items, setItems] = useState<CatalogueResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.admin.listResources({ resource_status: statusFilter, page_size: 50 });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load resources.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">{title}</h1>
          <p className="mt-1 text-xs text-ink-muted">{description}</p>
        </div>
        <Link href="/admin/resources" className="text-xs font-medium text-teal hover:underline">
          All Resources
        </Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {loading ? (
        <p className="text-sm text-ink-muted">Loading resources...</p>
      ) : items.length === 0 ? (
        <EmptyState title={`No ${title}`} description="No catalogue resources currently match this status." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/resources/${r.id}`} className="hover:text-teal">{r.title}</Link>
                  </td>
                  <td className="px-4 py-3">{r.category}</td>
                  <td className="px-4 py-3 text-ink-muted">{r.source_agency}</td>
                  <td className="px-4 py-3">{r.file_format}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={r.resource_status === 'published' ? 'success' : 'neutral'}>
                      {r.resource_status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/resources/${r.id}`} className="text-teal hover:underline">Inspect</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
