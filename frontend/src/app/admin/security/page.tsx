'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError, type RoleAuditLogItem } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

interface SecurityOverview {
  total_events: number;
  open_alerts: number;
  high_or_critical_events: number;
  rate_limit_violations: number;
  unauthorized_attempts: number;
  upload_validation_failures: number;
  rate_limit_scope: string;
}

interface SecurityEvent {
  event_id: string;
  event_type: string;
  severity: string;
  user_id?: string | null;
  request_id?: string | null;
  event_timestamp: string;
  outcome: string;
  error_code?: string | null;
}

interface SecurityAlert {
  alert_id: string;
  event_id: string;
  severity: string;
  title: string;
  description: string;
  status: string;
  created_at: string;
  resolution_notes?: string | null;
}

function AdminSecurityContent() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [logs, setLogs] = useState<RoleAuditLogItem[]>([]);
  const [severityFilter, setSeverityFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [ov, evs, alts, roleLogs] = await Promise.all([
        apiClient.adminSecurity.getOverview(token) as unknown as Promise<SecurityOverview>,
        apiClient.adminSecurity.listEvents(
          { severity: severityFilter || undefined, q: searchTerm || undefined },
          token
        ) as unknown as Promise<SecurityEvent[]>,
        apiClient.adminSecurity.listAlerts({}, token) as unknown as Promise<SecurityAlert[]>,
        apiClient.admin.listAuditLogs(token).catch(() => []),
      ]);
      setOverview(ov);
      setEvents(evs);
      setAlerts(alts);
      setLogs(roleLogs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load security monitoring data.');
    } finally {
      setLoading(false);
    }
  }, [user, severityFilter, searchTerm]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAlertStatus = async (alertId: string, status: 'investigating' | 'resolved' | 'dismissed') => {
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminSecurity.updateAlert(
        alertId,
        { status, resolution_notes: resolutionNotes.trim() || undefined },
        token
      );
      setNotice(`Alert ${alertId} marked as ${status}.`);
      setResolutionNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update security alert.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
            <Lock className="h-5 w-5 text-[#0095FF]" /> Security Monitoring &amp; Audit Logs
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Actual security events, high-severity alerts, rate-limit activity, and administrative role audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3.5 py-2 text-xs font-medium text-navy hover:bg-surface-alt"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error ? <ErrorMessage message={error} /> : null}
      {notice ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {overview ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Total Security Events</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.total_events}</p>
            <p className="mt-1 text-xs text-ink-muted">{overview.high_or_critical_events} high/critical</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Open Security Alerts</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.open_alerts}</p>
            <p className="mt-1 text-xs text-ink-muted">Requires admin review</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Unauthorized Attempts</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.unauthorized_attempts}</p>
            <p className="mt-1 text-xs text-ink-muted">{overview.upload_validation_failures} upload rejections</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Rate-Limit Violations</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.rate_limit_violations}</p>
            <p className="mt-1 text-xs text-ink-muted">Scope: {overview.rate_limit_scope.replace(/_/g, ' ')}</p>
          </Card>
        </div>
      ) : null}

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <ShieldAlert className="h-4 w-4 text-[#0095FF]" /> Security Alerts
          </h2>
          <input
            type="text"
            value={resolutionNotes}
            onChange={(e) => setResolutionNotes(e.target.value)}
            placeholder="Optional investigation / resolution notes..."
            className="min-w-[260px] rounded-lg border border-surface-border px-3 py-1.5 text-xs text-ink"
          />
        </div>
        <div className="mt-4 space-y-3">
          {alerts.length === 0 ? (
            <p className="text-xs text-ink-muted">No security alerts recorded.</p>
          ) : (
            alerts.map((a) => (
              <div key={a.alert_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface-border p-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold text-navy">
                      {a.title} <span className="ml-1 font-normal text-ink-muted">({a.severity})</span>
                    </p>
                    <p className="text-ink-muted">{a.description}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">{new Date(a.created_at).toLocaleString('en-IN')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge variant={a.status === 'resolved' ? 'success' : 'neutral'}>{a.status}</StatusBadge>
                  {a.status !== 'resolved' ? (
                    <button
                      type="button"
                      onClick={() => void handleAlertStatus(a.alert_id, 'resolved')}
                      className="rounded-md border border-surface-border px-2.5 py-1 text-xs font-medium text-navy hover:bg-surface-alt"
                    >
                      Mark Resolved
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-navy">Security Events</h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-lg border border-surface-border px-3 py-1.5 text-xs text-ink"
            >
              <option value="">All Severities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-ink-muted" />
              <input
                type="text"
                placeholder="Search event or user..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="rounded-lg border border-surface-border pl-8 pr-3 py-1.5 text-xs text-ink"
              />
            </div>
          </div>
        </div>
        <div className="mt-4">
          <DataTable
            data={events}
            rowKey={(e) => e.event_id}
            emptyMessage="No security events recorded."
            columns={[
              { key: 'type', header: 'Event Type', render: (e) => <span className="font-medium text-navy">{e.event_type}</span> },
              { key: 'severity', header: 'Severity', render: (e) => <StatusBadge>{e.severity}</StatusBadge> },
              { key: 'outcome', header: 'Outcome', render: (e) => <span>{e.outcome}</span> },
              { key: 'user', header: 'User ID', render: (e) => <span className="font-mono text-xs">{e.user_id || '—'}</span> },
              { key: 'time', header: 'Timestamp', render: (e) => new Date(e.event_timestamp).toLocaleString('en-IN') },
            ]}
          />
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-base font-semibold text-navy">Administrative Role Audit Logs</h2>
        <DataTable
          data={logs}
          rowKey={(l) => l.audit_id}
          emptyMessage="No role changes logged yet."
          columns={[
            { key: 'target', header: 'Target UID', render: (l) => <span className="font-mono text-xs">{l.target_uid}</span> },
            { key: 'prev', header: 'Previous Role', render: (l) => <StatusBadge>{l.previous_role}</StatusBadge> },
            { key: 'next', header: 'New Role', render: (l) => <StatusBadge variant="teal">{l.new_role}</StatusBadge> },
            { key: 'actor', header: 'Changed By', render: (l) => <span className="font-mono text-xs">{l.changed_by_uid}</span> },
            { key: 'time', header: 'Timestamp', render: (l) => new Date(l.timestamp).toLocaleString('en-IN') },
          ]}
        />
      </Card>
    </div>
  );
}

export default function AdminSecurityPage() {
  return (
    <RequireAuth allowedRoles={['admin', 'super_admin']}>
      <AdminSecurityContent />
    </RequireAuth>
  );
}
