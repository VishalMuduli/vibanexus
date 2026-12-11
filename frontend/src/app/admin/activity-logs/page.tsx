'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { AdminActivityLogItem } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminActivityLogsPage() {
  const [logs, setLogs] = useState<AdminActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await apiClient.adminDashboard.getActivityLogs(50));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load activity logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Administrator Activity & Audit Logs</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Immutable backend-recorded activity across catalogue updates and role assignments.
        </p>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading activity logs...</p>
      ) : logs.length === 0 ? (
        <EmptyState title="No Activity Recorded Yet" description="Administrative actions will appear here automatically." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {logs.map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">{row.timestamp}</td>
                  <td className="px-4 py-3 font-medium text-navy">{row.module}</td>
                  <td className="px-4 py-3">{row.action}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{row.actor}</td>
                  <td className="px-4 py-3 text-ink-muted">{row.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
