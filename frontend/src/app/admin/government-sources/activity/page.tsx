'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SourceVersionRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSourceActivityPage() {
  const [items, setItems] = useState<SourceVersionRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminGovSources.listVersions());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load source activity.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Government Source Activity History</h1>
        <Link href="/admin/government-sources" className="text-xs font-medium text-teal hover:underline">
          Back to Government Sources
        </Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {items.length === 0 ? (
        <EmptyState title="No Source Activity Recorded" description="Source updates and verification changes appear here." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Summary</th>
                <th className="px-4 py-3">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((v) => (
                <tr key={v.version_id}>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">{v.created_at}</td>
                  <td className="px-4 py-3 font-mono text-navy">{v.target_id}</td>
                  <td className="px-4 py-3">{v.change_summary}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{v.updated_by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
