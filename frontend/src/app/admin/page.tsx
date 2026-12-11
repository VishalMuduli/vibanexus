'use client';

import React, { useEffect, useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { AdminAnalyticsSummary } from '@/types';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminOverviewPage() {
  const [token, setToken] = useState('dev-admin-token');
  const [summary, setSummary] = useState<AdminAnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async (authToken: string) => {
    setError(null);
    try {
      const data = await apiClient.admin.getAnalytics(authToken);
      setSummary(data);
    } catch (err) {
      setSummary(null);
      setError(err instanceof ApiClientError ? err.message : 'Unable to load analytics.');
    }
  };

  useEffect(() => {
    loadAnalytics(token);
  }, []);

  const pendingCount = summary
    ? Math.max(0, summary.total_resources - summary.verified_resources - summary.unreachable_resources)
    : 0;

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <label className="text-xs font-medium text-ink-muted">
            Admin Bearer Token (Firebase ID Token or local dev token):
          </label>
          <div className="flex gap-2">
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-mono text-xs text-ink"
            />
            <button
              type="button"
              onClick={() => loadAnalytics(token)}
              className="rounded-md bg-teal px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
            >
              Refresh
            </button>
          </div>
        </div>
      </Card>

      {error ? <ErrorMessage message={error} onRetry={() => loadAnalytics(token)} /> : null}

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Total Resources</p>
            <p className="mt-2 text-2xl font-bold text-navy">{summary.total_resources}</p>
            <p className="mt-1 text-xs text-ink-muted">Live Firestore catalogue count</p>
          </Card>

          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Active Sources</p>
            <p className="mt-2 text-2xl font-bold text-navy">{summary.active_sources}</p>
            <p className="mt-1 text-xs text-ink-muted">Of {summary.total_sources} registered</p>
          </Card>

          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Verified Resources</p>
            <p className="mt-2 text-2xl font-bold text-teal-dark">{summary.verified_resources}</p>
            <p className="mt-1 text-xs text-ink-muted">Confirmed HTTP 2xx/3xx</p>
          </Card>

          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Pending Verification</p>
            <p className="mt-2 text-2xl font-bold text-amber-600">{pendingCount}</p>
            <p className="mt-1 text-xs text-ink-muted">Awaiting link verification</p>
          </Card>

          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Total Downloads</p>
            <p className="mt-2 text-2xl font-bold text-navy">—</p>
            <p className="mt-1 text-xs text-ink-muted">Download telemetry not yet enabled</p>
          </Card>

          <Card className="p-5">
            <p className="text-xs font-medium uppercase text-ink-muted">Registered Users</p>
            <p className="mt-2 text-2xl font-bold text-navy">—</p>
            <p className="mt-1 text-xs text-ink-muted">Managed via Firebase Auth</p>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
