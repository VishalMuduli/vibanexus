'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { FileUploadLogRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminFilesHistoryPage() {
  const [logs, setLogs] = useState<FileUploadLogRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setLogs(await apiClient.adminFiles.listHistory());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load upload history.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">File Upload History</h1>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">Back to Files</Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {error ? null : logs.length === 0 ? (
        <EmptyState title="No Upload Activity Recorded" description="Upload attempts and validation outcomes appear here." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Filename</th>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Result</th>
                <th className="px-4 py-3">Validation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {logs.map((l) => (
                <tr key={l.upload_id}>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">{l.timestamp}</td>
                  <td className="px-4 py-3 font-medium text-navy">{l.original_filename}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{l.resource_id}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={l.upload_result === 'success' ? 'success' : 'danger'}>
                      {l.upload_result}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{l.validation_result || l.error_details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
