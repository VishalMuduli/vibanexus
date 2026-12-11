'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SyncHistoryRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminSyncHistoryPage() {
  const [items, setItems] = useState<SyncHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listSyncHistory());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load synchronization history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">Manual Source Synchronization History</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Audit trail of administrator-triggered synchronization runs on explicitly approved official APIs.
          </p>
        </div>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading synchronization logs...</p>
      ) : items.length === 0 ? (
        <EmptyState
          title="No Synchronization Runs Recorded"
          description="Synchronization only runs when an administrator explicitly triggers an approved official API configuration."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Records (Rx / Ok / Err)</th>
                <th className="px-4 py-3">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((row) => (
                <tr key={row.sync_id}>
                  <td className="px-4 py-3 font-medium text-navy">{row.target_id}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{row.source_endpoint || '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={row.status === 'success' ? 'success' : 'danger'}>
                      {row.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {row.records_received} / {row.records_accepted} / {row.records_rejected}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{row.started_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
