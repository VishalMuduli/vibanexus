'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Database, HardDrive, RefreshCw, Server } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';

interface PerformanceOverview {
  backend_status: string;
  firebase_connected: boolean;
  measured_requests_count: number;
  avg_response_time_ms: number | null;
  p95_response_time_ms: number | null;
  server_error_count: number;
  cache_hits: number;
  cache_misses: number;
  cache_hit_rate_percent: number | null;
  measurement_source: string;
  recent_requests: Array<{
    path: string;
    method: string;
    status_code: number;
    duration_ms: number;
    request_id: string;
    measured_at: string;
  }>;
}

export default function AdminPerformancePage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<PerformanceOverview | null>(null);
  const [storageStats, setStorageStats] = useState<Record<string, unknown> | null>(null);
  const [dbStats, setDbStats] = useState<Record<string, unknown> | null>(null);
  const [gisStats, setGisStats] = useState<Record<string, unknown> | null>(null);
  const [aiStats, setAiStats] = useState<Record<string, unknown> | null>(null);
  const [dateFilter, setDateFilter] = useState('');
  const [componentFilter, setComponentFilter] = useState<'all' | 'api' | 'database' | 'storage' | 'gis' | 'ai'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [ov, st, db, gis, ai] = await Promise.all([
        apiClient.adminPerformance.getOverview(token, {
          date: dateFilter || undefined,
          component: componentFilter,
        }) as unknown as Promise<PerformanceOverview>,
        apiClient.adminPerformance.getComponent('storage', token),
        apiClient.adminPerformance.getComponent('database', token),
        apiClient.adminPerformance.getComponent('gis', token),
        apiClient.adminPerformance.getComponent('ai', token),
      ]);
      setOverview(ov);
      setStorageStats(st);
      setDbStats(db);
      setGisStats(gis);
      setAiStats(ai);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load performance metrics.');
    } finally {
      setLoading(false);
    }
  }, [user, dateFilter, componentFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton count={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
            <Activity className="h-5 w-5 text-[#0095FF]" /> Performance Monitoring
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Actual measured API response latencies, cache hit rates, storage counts, and Firestore readiness.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by Date"
            className="rounded-lg border border-surface-border bg-white px-3 py-1.5 text-xs text-ink"
          />
          <select
            value={componentFilter}
            onChange={(e) => setComponentFilter(e.target.value as 'all' | 'api' | 'database' | 'storage' | 'gis' | 'ai')}
            aria-label="Filter by System Component"
            className="rounded-lg border border-surface-border bg-white px-3 py-1.5 text-xs text-ink"
          >
            <option value="all">All Components</option>
            <option value="api">API</option>
            <option value="database">Database</option>
            <option value="storage">Storage</option>
            <option value="gis">GIS</option>
            <option value="ai">AI</option>
          </select>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3.5 py-2 text-xs font-medium text-navy hover:bg-surface-alt"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {error ? <ErrorMessage message={error} /> : null}

      {overview ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Backend Health</p>
            <p className="mt-1 text-2xl font-bold uppercase text-navy">{overview.backend_status}</p>
            <p className="mt-1 text-xs text-ink-muted">
              Firebase: {overview.firebase_connected ? 'Connected' : 'In-memory / Dev'}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Avg / P95 API Latency</p>
            <p className="mt-1 text-2xl font-bold text-navy">
              {overview.avg_response_time_ms !== null ? `${overview.avg_response_time_ms} ms` : 'Not available'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              P95: {overview.p95_response_time_ms !== null ? `${overview.p95_response_time_ms} ms` : '—'} ({overview.measurement_source})
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Cache Hit Rate</p>
            <p className="mt-1 text-2xl font-bold text-navy">
              {overview.cache_hit_rate_percent !== null ? `${overview.cache_hit_rate_percent}%` : 'No lookups yet'}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {overview.cache_hits} hits / {overview.cache_misses} misses
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">5xx Server Errors</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.server_error_count}</p>
            <p className="mt-1 text-xs text-ink-muted">Across {overview.measured_requests_count} measured requests</p>
          </Card>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <HardDrive className="h-4 w-4 text-[#0095FF]" /> Storage Metrics
          </h2>
          <div className="mt-3 space-y-1.5 text-xs text-ink">
            <p>
              Total Uploaded Files: <strong>{String(storageStats?.total_files ?? 0)}</strong>
            </p>
            <p>
              Total Recorded Bytes: <strong>{Number(storageStats?.total_bytes ?? 0).toLocaleString('en-IN')} bytes</strong>
            </p>
            <p className="text-ink-muted">Source: {String(storageStats?.measurement_source ?? 'measured')}</p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Database className="h-4 w-4 text-[#0095FF]" /> Database &amp; Billing Note
          </h2>
          <div className="mt-3 space-y-1.5 text-xs text-ink">
            <p>
              Measurement Source: <strong>{String(dbStats?.measurement_source ?? 'calculated_estimate')}</strong>
            </p>
            <p className="text-ink-muted">
              {String(dbStats?.note ?? 'Exact Firestore billing/read-quota metrics require Google Cloud Monitoring.')}
            </p>
            <p className="text-ink-muted">
              Spark Free Tier Limits: 50,000 reads/day · 20,000 writes/day · 20,000 deletes/day · 1 GiB storage.
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Activity className="h-4 w-4 text-[#0095FF]" /> GIS &amp; AI Processing Latency
          </h2>
          <div className="mt-3 space-y-1.5 text-xs text-ink">
            <p>
              GIS Requests: <strong>{String(gisStats?.request_count ?? 0)}</strong> · Avg:{' '}
              <strong>{gisStats?.avg_response_time_ms != null ? `${String(gisStats.avg_response_time_ms)} ms` : 'Not yet available'}</strong>
            </p>
            <p>
              AI Requests: <strong>{String(aiStats?.request_count ?? 0)}</strong> · Avg:{' '}
              <strong>{aiStats?.avg_response_time_ms != null ? `${String(aiStats.avg_response_time_ms)} ms` : 'Not yet available'}</strong>
            </p>
            <p className="text-ink-muted">
              Sources: GIS ({String(gisStats?.measurement_source ?? 'not_yet_available')}), AI ({String(aiStats?.measurement_source ?? 'not_yet_available')})
            </p>
          </div>
        </Card>
      </div>

      {overview ? (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Server className="h-4 w-4 text-[#0095FF]" /> Recent Measured API Requests
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-surface-border text-ink-muted">
                  <th className="py-2 pr-4 font-semibold">Method</th>
                  <th className="py-2 pr-4 font-semibold">Path</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 pr-4 font-semibold">Duration</th>
                  <th className="py-2 font-semibold">Request ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {overview.recent_requests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-ink-muted">
                      No requests recorded yet.
                    </td>
                  </tr>
                ) : (
                  overview.recent_requests.map((r) => (
                    <tr key={r.request_id}>
                      <td className="py-2 pr-4 font-semibold text-navy">{r.method}</td>
                      <td className="py-2 pr-4 font-mono text-[11px]">{r.path}</td>
                      <td className="py-2 pr-4">{r.status_code}</td>
                      <td className="py-2 pr-4">{r.duration_ms} ms</td>
                      <td className="py-2 font-mono text-[11px] text-ink-muted">{r.request_id}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
