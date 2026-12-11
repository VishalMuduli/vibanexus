'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, ResourceMetadataCompleteness } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminResourcesMetadataPage() {
  const [items, setItems] = useState<CatalogueResource[]>([]);
  const [completenessMap, setCompletenessMap] = useState<Record<string, ResourceMetadataCompleteness>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiClient.admin.listResources({ page_size: 25 });
      setItems(res.items);
      const entries = await Promise.all(
        res.items.map(async (r) => {
          try {
            const c = await apiClient.adminResourcesExt.getCompleteness(r.id);
            return [r.id, c] as const;
          } catch {
            return null;
          }
        })
      );
      const map: Record<string, ResourceMetadataCompleteness> = {};
      for (const e of entries) {
        if (e) map[e[0]] = e[1];
      }
      setCompletenessMap(map);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load metadata overview.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">Resource Metadata & Completeness</h1>
          <p className="mt-1 text-xs text-ink-muted">Inspect required metadata coverage and missing fields across catalogue records.</p>
        </div>
        <Link href="/admin/resources" className="text-xs font-medium text-teal hover:underline">All Resources</Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {items.length === 0 ? (
        <EmptyState title="No Catalogue Resources" description="Register a resource to inspect its metadata completeness." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Completeness</th>
                <th className="px-4 py-3">Missing Fields</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((r) => {
                const comp = completenessMap[r.id];
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-medium text-navy">{r.title}</td>
                    <td className="px-4 py-3 font-mono text-teal">{comp ? `${comp.completeness_percent}%` : '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{comp?.missing_fields.join(', ') || 'None'}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/admin/resources/${r.id}/edit`} className="text-teal hover:underline">Edit Metadata</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
