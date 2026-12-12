'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Download, FileSpreadsheet, RefreshCw, Settings } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  apiClient,
  type AnalyticsOverviewResponse,
  type AnalyticsReportRecord,
  type AnalyticsSettingsConfig,
} from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

export type AnalyticsTab =
  | 'overview'
  | 'resources'
  | 'downloads'
  | 'users'
  | 'sources'
  | 'storage'
  | 'gis'
  | 'toposheets'
  | 'satellite-data'
  | 'documents'
  | 'ai'
  | 'updates'
  | 'activity'
  | 'reports'
  | 'settings';

const NAV_TABS: Array<{ id: AnalyticsTab; label: string; href: string }> = [
  { id: 'overview', label: 'Overview', href: '/admin/analytics/overview' },
  { id: 'resources', label: 'Resources', href: '/admin/analytics/resources' },
  { id: 'downloads', label: 'Downloads', href: '/admin/analytics/downloads' },
  { id: 'sources', label: 'Gov Sources', href: '/admin/analytics/sources' },
  { id: 'users', label: 'Users', href: '/admin/analytics/users' },
  { id: 'storage', label: 'Storage', href: '/admin/analytics/storage' },
  { id: 'gis', label: 'GIS', href: '/admin/analytics/gis' },
  { id: 'toposheets', label: 'Toposheets', href: '/admin/analytics/toposheets' },
  { id: 'satellite-data', label: 'Satellite', href: '/admin/analytics/satellite-data' },
  { id: 'documents', label: 'Documents', href: '/admin/analytics/documents' },
  { id: 'ai', label: 'AI Usage', href: '/admin/analytics/ai' },
  { id: 'updates', label: 'Updates', href: '/admin/analytics/updates' },
  { id: 'activity', label: 'Admin Activity', href: '/admin/analytics/activity' },
  { id: 'reports', label: 'Reports & Export', href: '/admin/analytics/reports' },
  { id: 'settings', label: 'Settings', href: '/admin/analytics/settings' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AnalyticsSuiteView({ activeTab = 'overview' }: { activeTab?: AnalyticsTab }) {
  const { user } = useAuth();
  const [preset, setPreset] = useState('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(null);
  const [sectionData, setSectionData] = useState<Record<string, unknown> | null>(null);
  const [reports, setReports] = useState<AnalyticsReportRecord[]>([]);
  const [settings, setSettings] = useState<AnalyticsSettingsConfig | null>(null);
  const [reportName, setReportName] = useState('ViBa Nexus Platform Report');
  const [reportType, setReportType] = useState('resources');
  const [reportFormat, setReportFormat] = useState<'csv' | 'xlsx' | 'pdf'>('csv');
  const [generating, setGenerating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (activeTab === 'overview') {
        const [ov, tr] = await Promise.all([
          apiClient.analyticsSuite.getOverview({ preset, start_date: startDate || undefined, end_date: endDate || undefined }, token),
          apiClient.analyticsSuite.getTrends({ preset, start_date: startDate || undefined, end_date: endDate || undefined }, token),
        ]);
        setOverview(ov);
        setSectionData(tr as unknown as Record<string, unknown>);
      } else if (activeTab === 'resources') {
        setSectionData(await apiClient.analyticsSuite.getResources({}, token));
      } else if (activeTab === 'downloads') {
        setSectionData(
          await apiClient.analyticsSuite.getDownloads(
            { preset, start_date: startDate || undefined, end_date: endDate || undefined },
            token
          )
        );
      } else if (activeTab === 'reports') {
        setReports(await apiClient.analyticsSuite.listReports(token));
      } else if (activeTab === 'settings') {
        setSettings(await apiClient.analyticsSuite.getSettings(token));
      } else {
        const apiKey = activeTab === 'sources' ? 'government-sources' : activeTab;
        setSectionData(await apiClient.analyticsSuite.getSection(apiKey, token));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, endDate, preset, startDate, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const created = await apiClient.analyticsSuite.generateReport(
        {
          report_name: reportName.trim(),
          report_type: reportType,
          file_format: reportFormat,
          preset,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        },
        token
      );
      setMsg(`Report "${created.report_name}" (${created.file_format.toUpperCase()}, ${created.row_count} rows) generated.`);
      setReports(await apiClient.analyticsSuite.listReports(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadReport = async (rep: AnalyticsReportRecord) => {
    const token = (await user?.getIdToken()) || undefined;
    const resp = await fetch(apiClient.analyticsSuite.getReportDownloadUrl(rep.report_id), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resp.ok) {
      setError('Failed to download generated report.');
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rep.report_id}.${rep.file_format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const saved = await apiClient.analyticsSuite.updateSettings(settings, token);
      setSettings(saved);
      setMsg('Analytics settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save analytics settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Analytics &amp; Administrative Reporting</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Verified metrics from live platform records ({overview?.timezone || 'Asia/Kolkata'}). Untracked metrics are clearly marked.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-navy"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="last_7_days">Last 7 Days</option>
            <option value="last_30_days">Last 30 Days</option>
            <option value="last_90_days">Last 90 Days</option>
            <option value="current_month">Current Month</option>
            <option value="previous_month">Previous Month</option>
            <option value="current_year">Current Year</option>
            <option value="previous_year">Previous Year</option>
            <option value="custom">Custom Range</option>
          </select>
          {preset === 'custom' ? (
            <>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded border border-surface-border px-2 py-1" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded border border-surface-border px-2 py-1" />
            </>
          ) : null}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-surface-border pb-3">
        {NAV_TABS.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              t.id === activeTab ? 'bg-navy text-white' : 'bg-white text-ink-muted hover:bg-surface-muted hover:text-navy'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {msg ? (
        <div className="rounded-md border border-teal/30 bg-teal/5 px-4 py-2.5 text-xs font-medium text-navy">{msg}</div>
      ) : null}
      {error ? <ErrorMessage message={error} onRetry={load} /> : null}
      {loading ? <LoadingSkeleton count={3} /> : null}

      {/* OVERVIEW */}
      {!loading && activeTab === 'overview' && overview ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Registered Users</p>
              <p className="mt-1 text-2xl font-bold text-navy">{overview.metrics.total_registered_users}</p>
              <Link href="/admin/analytics/users" className="mt-2 inline-block text-[11px] text-teal hover:underline">View User Analytics</Link>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Published / Verified Resources</p>
              <p className="mt-1 text-2xl font-bold text-navy">
                {overview.metrics.total_published_resources} / {overview.metrics.total_verified_resources}
              </p>
              <Link href="/admin/analytics/resources" className="mt-2 inline-block text-[11px] text-teal hover:underline">View Resource Analytics</Link>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Download Requests / Confirmed</p>
              <p className="mt-1 text-2xl font-bold text-navy">
                {overview.metrics.total_download_requests} / {overview.metrics.confirmed_completed_downloads}
              </p>
              <Link href="/admin/analytics/downloads" className="mt-2 inline-block text-[11px] text-teal hover:underline">View Download Analytics</Link>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Recorded Storage / Available Files</p>
              <p className="mt-1 text-2xl font-bold text-navy">
                {formatBytes(overview.metrics.recorded_storage_bytes)} ({overview.metrics.total_available_files}/{overview.metrics.total_uploaded_files})
              </p>
              <Link href="/admin/analytics/storage" className="mt-2 inline-block text-[11px] text-teal hover:underline">View Storage Analytics</Link>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-4 text-xs">
              <p className="font-semibold text-navy">Government Sources</p>
              <p className="mt-1 text-ink-muted">
                {overview.metrics.total_verified_government_sources} verified of {overview.metrics.total_government_sources} total
              </p>
            </Card>
            <Card className="p-4 text-xs">
              <p className="font-semibold text-navy">Resource View Tracking</p>
              <p className="mt-1 text-ink-muted">
                {overview.metrics.total_resource_views !== null
                  ? `${overview.metrics.total_resource_views} tracked views`
                  : 'Tracking Not Configured'}
              </p>
            </Card>
            <Card className="p-4 text-xs">
              <p className="font-semibold text-navy">AI Requests Processed</p>
              <p className="mt-1 text-ink-muted">
                {overview.metrics.ai_requests_processed !== null
                  ? `${overview.metrics.ai_requests_processed} requests`
                  : 'Tracking Not Configured'}
              </p>
            </Card>
          </div>
        </div>
      ) : null}

      {/* GENERIC STRUCTURED BREAKDOWN FOR DOMAIN TABS */}
      {!loading &&
      !['overview', 'reports', 'settings'].includes(activeTab) &&
      sectionData ? (
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold capitalize text-navy">{activeTab.replace('-', ' ')} Analytics</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(sectionData).map(([k, v]) => {
              if (Array.isArray(v)) {
                return (
                  <div key={k} className="rounded-md border border-surface-border p-3 text-xs sm:col-span-2 lg:col-span-3">
                    <p className="mb-2 font-semibold capitalize text-navy">{k.replace(/_/g, ' ')} ({v.length})</p>
                    {v.length === 0 ? (
                      <p className="text-ink-muted">No records available.</p>
                    ) : (
                      <div className="max-h-64 overflow-auto">
                        <pre className="whitespace-pre-wrap font-mono text-[11px] text-ink-muted">
                          {JSON.stringify(v.slice(0, 20), null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              }
              if (v && typeof v === 'object') {
                const entries = Object.entries(v as Record<string, unknown>);
                return (
                  <div key={k} className="rounded-md border border-surface-border p-3 text-xs">
                    <p className="mb-2 font-semibold capitalize text-navy">{k.replace(/_/g, ' ')}</p>
                    {entries.length === 0 ? (
                      <p className="text-ink-muted">No records.</p>
                    ) : (
                      <ul className="space-y-1">
                        {entries.map(([subK, subV]) => (
                          <li key={subK} className="flex justify-between">
                            <span className="text-ink-muted">{subK}</span>
                            <span className="font-semibold text-navy">{String(subV)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              }
              return (
                <div key={k} className="rounded-md border border-surface-border p-3 text-xs">
                  <p className="capitalize text-ink-muted">{k.replace(/_/g, ' ')}</p>
                  <p className="mt-1 text-lg font-bold text-navy">
                    {v === null ? 'Not Available' : String(v)}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {/* REPORTS & EXPORT */}
      {!loading && activeTab === 'reports' ? (
        <div className="space-y-6">
          <Card className="p-5 text-xs">
            <div className="mb-3 flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-teal" />
              <h2 className="text-sm font-semibold text-navy">Generate Administrative Report (CSV, XLSX, PDF)</h2>
            </div>
            <form onSubmit={handleGenerateReport} className="grid gap-3 sm:grid-cols-4">
              <input
                type="text"
                required
                value={reportName}
                onChange={(e) => setReportName(e.target.value)}
                placeholder="Report title"
                className="rounded-md border border-surface-border px-3 py-2 sm:col-span-2"
              />
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className="rounded-md border border-surface-border px-3 py-2"
              >
                <option value="resources">Resource Catalogue</option>
                <option value="downloads">Downloads</option>
                <option value="government_sources">Government Sources</option>
                <option value="storage">File Storage</option>
              </select>
              <select
                value={reportFormat}
                onChange={(e) => setReportFormat(e.target.value as 'csv' | 'xlsx' | 'pdf')}
                className="rounded-md border border-surface-border px-3 py-2"
              >
                <option value="csv">CSV</option>
                <option value="xlsx">Excel (XLSX)</option>
                <option value="pdf">PDF</option>
              </select>
              <div className="sm:col-span-4">
                <button
                  type="submit"
                  disabled={generating}
                  className="rounded-md bg-navy px-4 py-2 font-medium text-white hover:bg-navy-light disabled:opacity-60"
                >
                  {generating ? 'Generating...' : 'Generate Report'}
                </button>
              </div>
            </form>
          </Card>

          <Card className="p-5 text-xs">
            <h2 className="mb-3 text-sm font-semibold text-navy">Generated Report History ({reports.length})</h2>
            {reports.length === 0 ? (
              <EmptyState title="No generated reports yet" description="Generate a CSV, XLSX, or PDF report above." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                    <tr>
                      <th className="px-3 py-2">Report</th>
                      <th className="px-3 py-2">Period</th>
                      <th className="px-3 py-2">Format</th>
                      <th className="px-3 py-2">Rows / Size</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {reports.map((rep) => (
                      <tr key={rep.report_id}>
                        <td className="px-3 py-2 font-medium text-navy">{rep.report_name}</td>
                        <td className="px-3 py-2 text-ink-muted">{rep.date_range}</td>
                        <td className="px-3 py-2"><StatusBadge variant="navy">{rep.file_format.toUpperCase()}</StatusBadge></td>
                        <td className="px-3 py-2">{rep.row_count} rows · {formatBytes(rep.file_size_bytes)}</td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => void handleDownloadReport(rep)}
                            className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* SETTINGS */}
      {!loading && activeTab === 'settings' && settings ? (
        <Card className="p-6 text-xs">
          <div className="mb-4 flex items-center gap-2">
            <Settings className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold text-navy">Analytics &amp; Privacy Settings</h2>
          </div>
          <form onSubmit={handleSaveSettings} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-navy">Default Timezone</label>
              <input
                type="text"
                value={settings.default_timezone}
                onChange={(e) => setSettings({ ...settings, default_timezone: e.target.value })}
                className="mt-1 w-full rounded border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-navy">Event Retention (days)</label>
              <input
                type="number"
                value={settings.retention_days}
                onChange={(e) => setSettings({ ...settings, retention_days: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-surface-border px-3 py-2"
              />
            </div>
            <label className="flex items-center gap-2 font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.anonymize_user_ids}
                onChange={(e) => setSettings({ ...settings, anonymize_user_ids: e.target.checked })}
              />
              Anonymize user identifiers in reports
            </label>
            <label className="flex items-center gap-2 font-medium text-navy">
              <input
                type="checkbox"
                checked={settings.track_resource_views}
                onChange={(e) => setSettings({ ...settings, track_resource_views: e.target.checked })}
              />
              Enable resource detail view tracking
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-md bg-navy px-4 py-2 font-medium text-white hover:bg-navy-light">
                Save Analytics Settings
              </button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
