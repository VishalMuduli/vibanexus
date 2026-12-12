'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  FileCheck2,
  FileWarning,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  apiClient,
  type DownloadLogRecord,
  type DownloadOverviewStats,
  type DownloadRequestRecord,
  type DownloadSettingsConfig,
  type FileAvailabilityCheckRecord,
} from '@/lib/api-client';
import type { ResourceFileRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

interface Props {
  initialTab?: 'overview' | 'requests' | 'completed' | 'failed' | 'denied' | 'files' | 'logs' | 'settings';
}

const TABS = [
  { id: 'overview', label: 'Overview', href: '/admin/download-verification' },
  { id: 'requests', label: 'All Requests', href: '/admin/download-verification/requests' },
  { id: 'completed', label: 'Completed', href: '/admin/download-verification/completed' },
  { id: 'failed', label: 'Failed', href: '/admin/download-verification/failed' },
  { id: 'denied', label: 'Denied', href: '/admin/download-verification/denied' },
  { id: 'files', label: 'File Availability', href: '/admin/download-verification/files' },
  { id: 'logs', label: 'Activity Logs', href: '/admin/download-verification/logs' },
  { id: 'settings', label: 'Settings', href: '/admin/download-verification/settings' },
] as const;

export function DownloadVerificationView({ initialTab = 'overview' }: Props) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<DownloadOverviewStats | null>(null);
  const [requests, setRequests] = useState<DownloadRequestRecord[]>([]);
  const [requestsTotal, setRequestsTotal] = useState(0);
  const [logs, setLogs] = useState<DownloadLogRecord[]>([]);
  const [files, setFiles] = useState<ResourceFileRecord[]>([]);
  const [checkResults, setCheckResults] = useState<Record<string, FileAvailabilityCheckRecord>>({});
  const [settings, setSettings] = useState<DownloadSettingsConfig | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [page, setPage] = useState(1);
  const [savingSettings, setSavingSettings] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (initialTab === 'overview') {
        const [ov, reqRes] = await Promise.all([
          apiClient.downloadVerification.getOverview(token),
          apiClient.downloadVerification.listRequests({ page: 1, page_size: 10 }, token),
        ]);
        setOverview(ov);
        setRequests(reqRes.items);
        setRequestsTotal(reqRes.total);
      } else if (['requests', 'completed', 'failed', 'denied'].includes(initialTab)) {
        const statusFilter = initialTab === 'requests' ? undefined : initialTab;
        const reqRes = await apiClient.downloadVerification.listRequests(
          { status: statusFilter, q: searchQ || undefined, page, page_size: 25 },
          token
        );
        setRequests(reqRes.items);
        setRequestsTotal(reqRes.total);
      } else if (initialTab === 'files') {
        const list = await apiClient.downloadVerification.listFiles(token);
        setFiles(list);
      } else if (initialTab === 'logs') {
        const logRes = await apiClient.downloadVerification.listLogs({ page, page_size: 50 }, token);
        setLogs(logRes.items);
      } else if (initialTab === 'settings') {
        const cfg = await apiClient.downloadVerification.getSettings(token);
        setSettings(cfg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load download verification data.');
    } finally {
      setLoading(false);
    }
  }, [user, initialTab, page, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleVerifyFile = async (fileId: string, retry = false) => {
    setActionMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const res = retry
        ? await apiClient.downloadVerification.retryFile(fileId, token)
        : await apiClient.downloadVerification.verifyFile(fileId, {}, token);
      setCheckResults((prev) => ({ ...prev, [fileId]: res }));
      setActionMsg(`Checked ${fileId}: ${res.availability_status} (Checksum: ${res.checksum_status}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File verification failed.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setActionMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = await apiClient.downloadVerification.updateSettings(settings, token);
      setSettings(updated);
      setActionMsg('Download verification settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Download Verification & Security</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Verify genuine storage availability, SHA-256 integrity, access permissions, and download activity logs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-surface-border pb-3">
        {TABS.map((t) => {
          const active = t.id === initialTab;
          return (
            <Link
              key={t.id}
              href={t.href}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active ? 'bg-navy text-white' : 'bg-white text-ink-muted hover:bg-surface-muted hover:text-navy'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>

      {actionMsg ? (
        <div className="rounded-md border border-teal/30 bg-teal/5 px-4 py-2.5 text-xs font-medium text-navy">
          {actionMsg}
        </div>
      ) : null}

      {error ? <ErrorMessage message={error} onRetry={loadData} /> : null}

      {loading ? <LoadingSkeleton count={3} /> : null}

      {/* OVERVIEW */}
      {!loading && initialTab === 'overview' && overview ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Total Requests</span>
                <FileCheck2 className="h-4 w-4 text-teal" />
              </div>
              <p className="mt-2 text-2xl font-bold text-navy">{overview.total_requests}</p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Completed Downloads</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-navy">{overview.completed_downloads}</p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Failed / Denied</span>
                <ShieldAlert className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-navy">
                {overview.failed_downloads} / {overview.denied_downloads}
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span>Unavailable / Unverified Files</span>
                <FileWarning className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-navy">
                {overview.unavailable_files} / {overview.files_requiring_verification}
              </p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-navy">Most Downloaded Published Resources</h2>
              {overview.most_downloaded_resources.length === 0 ? (
                <p className="mt-3 text-xs text-ink-muted">No completed downloads recorded yet.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {overview.most_downloaded_resources.map((item) => (
                    <li
                      key={item.resource_id}
                      className="flex items-center justify-between rounded-md border border-surface-border px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-navy">{item.title}</span>
                      <StatusBadge variant="teal">{item.completed_downloads} completed</StatusBadge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-sm font-semibold text-navy">Operational Summary</h2>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between border-b border-surface-border pb-1.5">
                  <dt className="text-ink-muted">Currently In Progress / Authorized</dt>
                  <dd className="font-semibold text-navy">{overview.in_progress_downloads}</dd>
                </div>
                <div className="flex justify-between border-b border-surface-border pb-1.5">
                  <dt className="text-ink-muted">Unique Resources Downloaded</dt>
                  <dd className="font-semibold text-navy">{overview.unique_resources_downloaded}</dd>
                </div>
                <div className="flex justify-between pb-1.5">
                  <dt className="text-ink-muted">Files Requiring Verification</dt>
                  <dd className="font-semibold text-navy">{overview.files_requiring_verification}</dd>
                </div>
              </dl>
            </Card>
          </div>
        </div>
      ) : null}

      {/* REQUESTS TABLE (shared for overview recent + requests + completed + failed + denied) */}
      {!loading && ['overview', 'requests', 'completed', 'failed', 'denied'].includes(initialTab) ? (
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-navy">
              {initialTab === 'overview' ? 'Recent Download Requests' : 'Download Requests'} ({requestsTotal})
            </h2>
            {initialTab !== 'overview' ? (
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                  <input
                    type="text"
                    value={searchQ}
                    onChange={(e) => {
                      setPage(1);
                      setSearchQ(e.target.value);
                    }}
                    placeholder="Search download ID, resource, file..."
                    className="rounded-md border border-surface-border bg-white py-1.5 pl-8 pr-3 text-xs text-ink focus:border-teal focus:outline-none"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {requests.length === 0 ? (
            <EmptyState
              title="No download requests recorded"
              description="Real download authorization, completion, denial, and failure events will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                  <tr>
                    <th className="px-3 py-2.5">Download ID</th>
                    <th className="px-3 py-2.5">Resource</th>
                    <th className="px-3 py-2.5">File / Format</th>
                    <th className="px-3 py-2.5">Actor</th>
                    <th className="px-3 py-2.5">Requested At</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {requests.map((r) => (
                    <tr key={r.download_id} className="hover:bg-surface-muted/50">
                      <td className="px-3 py-2.5 font-mono text-[11px] text-navy">{r.download_id}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-navy">{r.resource_title || r.resource_id}</div>
                        <div className="text-[11px] text-ink-muted">{r.resource_id}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div>{r.file_name || 'External / Resource'}</div>
                        <div className="text-[11px] text-ink-muted">
                          {r.file_format || '—'} · {r.file_version_id || 'v1.0'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        {r.user_id || r.anonymous_session_id || 'anonymous'}
                      </td>
                      <td className="px-3 py-2.5 text-ink-muted">
                        {new Date(r.requested_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          variant={
                            r.status === 'completed'
                              ? 'success'
                              : r.status === 'denied' || r.status === 'failed'
                              ? 'warning'
                              : 'navy'
                          }
                        >
                          {r.status}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/admin/download-verification/${r.download_id}`}
                          className="font-medium text-teal hover:underline"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* FILE AVAILABILITY */}
      {!loading && initialTab === 'files' ? (
        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">File Storage Availability & SHA-256 Checks</h2>
          {files.length === 0 ? (
            <EmptyState
              title="No uploaded resource files"
              description="Upload files in File Management to inspect storage availability and SHA-256 checksums."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                  <tr>
                    <th className="px-3 py-2.5">File</th>
                    <th className="px-3 py-2.5">Resource</th>
                    <th className="px-3 py-2.5">Provider</th>
                    <th className="px-3 py-2.5">Availability</th>
                    <th className="px-3 py-2.5">SHA-256</th>
                    <th className="px-3 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {files.map((f) => {
                    const chk = checkResults[f.file_id];
                    return (
                      <tr key={f.file_id}>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-navy">{f.original_filename}</div>
                          <div className="font-mono text-[11px] text-ink-muted">{f.file_id}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">{f.resource_id}</td>
                        <td className="px-3 py-2.5">{f.storage_provider}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge
                            variant={
                              (chk?.availability_status || f.availability_status) === 'available'
                                ? 'success'
                                : 'warning'
                            }
                          >
                            {chk?.availability_status || f.availability_status}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-ink-muted">
                          {chk ? chk.checksum_status : f.checksum_sha256 ? `${f.checksum_sha256.slice(0, 12)}...` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleVerifyFile(f.file_id, false)}
                              className="rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-navy hover:border-teal"
                            >
                              Verify Storage
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerifyFile(f.file_id, true)}
                              className="rounded border border-surface-border px-2 py-1 text-[11px] font-medium text-ink-muted hover:text-navy"
                            >
                              Retry
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* LOGS */}
      {!loading && initialTab === 'logs' ? (
        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold text-navy">Download Activity & Security Logs</h2>
          {logs.length === 0 ? (
            <EmptyState title="No download logs yet" description="Download authorization and failure events will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                  <tr>
                    <th className="px-3 py-2.5">Timestamp</th>
                    <th className="px-3 py-2.5">Download ID</th>
                    <th className="px-3 py-2.5">Event</th>
                    <th className="px-3 py-2.5">Outcome</th>
                    <th className="px-3 py-2.5">Reason / Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {logs.map((l) => (
                    <tr key={l.log_id}>
                      <td className="px-3 py-2 text-ink-muted">{new Date(l.event_timestamp).toLocaleString()}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-navy">
                        <Link href={`/admin/download-verification/${l.download_id}`} className="hover:underline">
                          {l.download_id}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{l.event_type}</td>
                      <td className="px-3 py-2">
                        <StatusBadge variant={l.outcome === 'completed' || l.outcome === 'authorized' ? 'success' : 'warning'}>
                          {l.outcome}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2 text-ink-muted">{l.failure_reason || l.error_code || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* SETTINGS */}
      {!loading && initialTab === 'settings' && settings ? (
        <Card className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <Settings className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold text-navy">Download Security & Verification Settings</h2>
          </div>
          <form onSubmit={handleSaveSettings} className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.downloads_enabled}
                onChange={(e) => setSettings({ ...settings, downloads_enabled: e.target.checked })}
              />
              Enable Platform Downloads
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.public_downloads_enabled}
                onChange={(e) => setSettings({ ...settings, public_downloads_enabled: e.target.checked })}
              />
              Allow Public Downloads Without Login
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.verify_storage_before_download}
                onChange={(e) => setSettings({ ...settings, verify_storage_before_download: e.target.checked })}
              />
              Verify Real Storage Object Before Download
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.verify_checksum_before_download}
                onChange={(e) => setSettings({ ...settings, verify_checksum_before_download: e.target.checked })}
              />
              Enforce SHA-256 Checksum Match Before Download
            </label>

            <div>
              <label className="block text-xs font-medium text-navy">Signed URL Expiration (seconds)</label>
              <input
                type="number"
                min={60}
                max={3600}
                value={settings.signed_url_expiration_seconds}
                onChange={(e) =>
                  setSettings({ ...settings, signed_url_expiration_seconds: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-surface-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy">Maximum File Size (MB)</label>
              <input
                type="number"
                min={1}
                max={2048}
                value={settings.maximum_file_size_mb}
                onChange={(e) => setSettings({ ...settings, maximum_file_size_mb: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-surface-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy">Rate Limit (requests / minute)</label>
              <input
                type="number"
                min={1}
                max={600}
                value={settings.rate_limit_per_minute}
                onChange={(e) => setSettings({ ...settings, rate_limit_per_minute: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-surface-border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-navy">Log Retention (days)</label>
              <input
                type="number"
                min={7}
                max={3650}
                value={settings.log_retention_days}
                onChange={(e) => setSettings({ ...settings, log_retention_days: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-surface-border px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-light disabled:opacity-60"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
