'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovSourceRecord, SourceVerificationRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminSourceVerificationQueuePage() {
  const [sources, setSources] = useState<GovSourceRecord[]>([]);
  const [history, setHistory] = useState<SourceVerificationRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [allSources, verHist] = await Promise.all([
        apiClient.adminConnectors.listSources(),
        apiClient.adminGovSources.listVerifications(),
      ]);
      setSources(allSources.filter((s) => !s.is_verified));
      setHistory(verHist);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load verification queue.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Government Source Verification Queue</h1>
        <Link href="/admin/government-sources" className="text-xs font-medium text-teal hover:underline">
          Back to Government Sources
        </Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Awaiting Verification ({sources.length})</h2>
        {sources.length === 0 ? (
          <EmptyState title="No Sources Pending Verification" description="All registered sources have been reviewed." />
        ) : (
          <div className="mt-3 space-y-2">
            {sources.map((s) => (
              <Link
                key={s.source_id}
                href={`/admin/government-sources/${s.source_id}`}
                className="flex items-center justify-between rounded border border-surface-border p-3 hover:border-teal"
              >
                <div>
                  <p className="font-semibold text-navy">{s.source_name}</p>
                  <p className="text-ink-muted">{s.department_name} · {s.official_website}</p>
                </div>
                <StatusBadge variant="warning">{s.status}</StatusBadge>
              </Link>
            ))}
          </div>
        )}
      </Card>
      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Recent Verification Decisions ({history.length})</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-ink-muted">No verification decisions recorded yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {history.map((h) => (
              <div key={h.verification_id} className="rounded border border-surface-border p-3">
                <span className="font-semibold text-navy">{h.decision.toUpperCase()}</span> ({h.source_id}) — {h.evidence_notes}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
