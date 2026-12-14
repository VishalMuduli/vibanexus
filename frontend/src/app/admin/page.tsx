'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCircle2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type {
  AdminDashboardSummary,
  AdminGlobalSearchResponse,
  AdminNotificationItem,
  AdminPendingTasks,
  AdminSystemStatus,
} from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminOverviewPage() {
  const { user, loading: authLoading } = useAuth();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [tasks, setTasks] = useState<AdminPendingTasks | null>(null);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [kycPendingCount, setKycPendingCount] = useState<number>(0);
  const [systemStatus, setSystemStatus] = useState<AdminSystemStatus | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<AdminGlobalSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      const [sum, tsk, notifs, sys, kycNotifs] = await Promise.all([
        apiClient.adminDashboard.getSummary(token),
        apiClient.adminDashboard.getPendingTasks(token),
        apiClient.adminDashboard.getNotifications(token),
        apiClient.adminDashboard.getSystemStatus(token),
        apiClient.adminKycAndSubs.listKycNotifications('pending', token).catch(() => ({ pending_count: 0, notifications: [] })),
      ]);
      setSummary(sum);
      setTasks(tsk);
      setNotifications(notifs);
      setSystemStatus(sys);
      setKycPendingCount(kycNotifs.pending_count ?? (kycNotifs.notifications?.length || 0));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load admin dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleGlobalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResult(null);
      return;
    }
    try {
      setSearchResult(await apiClient.adminDashboard.search(searchQuery.trim()));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Admin search failed.');
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await apiClient.adminDashboard.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch {
      // ignore transient error
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">ViBa Nexus Admin Dashboard</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Centralized operational control for private GIS resources, categories, uploads, users, and system services.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadDashboard()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Live Counts
        </Button>
      </div>

      {/* Global Admin Search */}
      <Card className="p-4">
        <form onSubmit={handleGlobalSearch} className="flex flex-wrap gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Global admin search across resources and users..."
            className="flex-1 rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <Button type="submit" size="sm">
            <Search className="mr-1.5 h-3.5 w-3.5" /> Search
          </Button>
          {searchResult && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setSearchResult(null);
              }}
            >
              Clear
            </Button>
          )}
        </form>

        {searchResult && (
          <div className="mt-3 grid gap-3 border-t border-surface-border pt-3 text-xs sm:grid-cols-3">
            <div>
              <p className="font-semibold text-navy">Resources ({searchResult.resources.length})</p>
              {searchResult.resources.map((r) => (
                <Link key={r.id} href={`/admin/resources/${r.id}`} className="mt-1 block text-teal hover:underline">
                  {r.title} ({r.status})
                </Link>
              ))}
            </div>
            <div>
              <p className="font-semibold text-navy">Users ({searchResult.users.length})</p>
              {searchResult.users.map((u) => (
                <Link key={u.uid} href="/admin/users" className="mt-1 block text-teal hover:underline">
                  {u.full_name || u.email} ({u.role})
                </Link>
              ))}
            </div>
          </div>
        )}
      </Card>

      {error && <ErrorMessage message={error} onRetry={loadDashboard} />}

      {/* Summary Statistic Cards */}
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/admin/kyc">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Pending KYC Requests</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-600">{kycPendingCount}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Awaiting admin KYC review</p>
            </Card>
          </Link>

          <Link href="/admin/resources">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Published Resources</p>
              <p className="mt-1.5 text-2xl font-bold text-teal">{summary.resources.published}</p>
              <p className="mt-1 text-[11px] text-ink-muted">
                Total: {summary.resources.total} · Draft: {summary.resources.draft}
              </p>
            </Card>
          </Link>

          <Link href="/admin/kyc">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Pending KYC Requests</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-600">{kycPendingCount}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Awaiting admin KYC review</p>
            </Card>
          </Link>

          <Link href="/admin/resources">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Pending Verification</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-600">{summary.resources.pending_verification}</p>
              <p className="mt-1 text-[11px] text-ink-muted">
                Rejected: {summary.resources.rejected} · Archived: {summary.resources.archived}
              </p>
            </Card>
          </Link>

          <Link href="/admin/users">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Registered Users</p>
              <p className="mt-1.5 text-2xl font-bold text-navy">{summary.users.total}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Active accounts: {summary.users.active}</p>
            </Card>
          </Link>

          <Link href="/admin/kyc">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Pending KYC Requests</p>
              <p className="mt-1.5 text-2xl font-bold text-amber-600">{kycPendingCount}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Awaiting admin KYC review</p>
            </Card>
          </Link>

          <Link href="/admin/resources">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Hosted Files</p>
              <p className="mt-1.5 text-2xl font-bold text-navy">{summary.resources.hosted_files}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Stored via Firebase Storage</p>
            </Card>
          </Link>

          <Link href="/admin/verify">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Downloads Recorded</p>
              <p className="mt-1.5 text-2xl font-bold text-navy">{summary.downloads.total}</p>
              <p className="mt-1 text-[11px] text-ink-muted">
                Confirmed: {summary.downloads.successful} · Failed: {summary.downloads.failed}
              </p>
            </Card>
          </Link>

          <Link href="/admin/ai-settings">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">AI Service</p>
              <p className="mt-1.5 text-lg font-bold text-navy">{summary.ai.provider}</p>
              <p className="mt-1 text-[11px] text-ink-muted">
                {summary.ai.enabled ? `Enabled (${summary.ai.model})` : 'Fallback / Disabled'}
              </p>
            </Card>
          </Link>

          <Link href="/admin/activity-logs">
            <Card className="p-4 transition hover:border-teal">
              <p className="text-xs font-medium uppercase text-ink-muted">Resource Updates</p>
              <p className="mt-1.5 text-2xl font-bold text-navy">{summary.updates_count}</p>
              <p className="mt-1 text-[11px] text-ink-muted">Recorded catalogue changes</p>
            </Card>
          </Link>
        </div>
      )}

      {/* Quick Actions */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Quick Actions</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Link href="/admin/resources/add" className="rounded-md bg-teal px-3 py-1.5 font-medium text-white hover:bg-teal-dark">
            Add New Resource
          </Link>
          <Link href="/admin/files/upload" className="rounded-md bg-navy px-3 py-1.5 font-medium text-white hover:bg-navy/90">
            Upload Resource File
          </Link>
          <Link href="/admin/download-verification" className="rounded-md border border-surface-border px-3 py-1.5 font-medium text-navy hover:border-teal">
            Download Verification
          </Link>
          <Link href="/admin/forest-environment/add" className="rounded-md border border-surface-border px-3 py-1.5 font-medium text-navy hover:border-teal">
            Register Forest & Env Dataset
          </Link>
          <Link href="/admin/ai-settings" className="rounded-md border border-surface-border px-3 py-1.5 font-medium text-navy hover:border-teal">
            Manage AI Settings
          </Link>
        </div>
      </Card>

      {/* GIS Modules Overview */}
      {summary && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-navy">GIS & Data Modules Overview</h2>
          <div className="mt-3 grid gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'GIS Data Library', count: summary.gis_modules.gis_datasets, href: '/admin/gis-data' },
              { label: 'Satellite Data', count: summary.gis_modules.satellite_products, href: '/admin/satellite-data' },
              { label: 'Map Gallery', count: summary.gis_modules.map_gallery, href: '/admin/map-gallery' },
              { label: 'India Boundaries', count: summary.gis_modules.administrative_boundaries, href: '/admin/administrative-boundaries' },
              { label: 'Forest & Environment', count: summary.gis_modules.forest_environment, href: '/admin/forest-environment' },
            ].map((m) => (
              <Link
                key={m.href}
                href={m.href}
                className="flex items-center justify-between rounded border border-surface-border bg-surface-muted px-3 py-2 hover:border-teal"
              >
                <span className="font-medium text-navy">{m.label}</span>
                <span className="font-mono font-semibold text-teal">{m.count ?? 0}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Pending Tasks */}
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">Pending Verification Tasks</h2>
          {!tasks || (tasks.pending_resources.length === 0 && tasks.pending_sources.length === 0) ? (
            <p className="mt-2 text-ink-muted">No pending verification tasks.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {tasks.pending_resources.map((r) => (
                <Link key={r.id} href={r.href} className="flex items-center justify-between rounded border border-surface-border p-2.5 hover:border-teal">
                  <span className="font-medium text-navy">{r.title}</span>
                  <StatusBadge variant="warning">{r.status}</StatusBadge>
                </Link>
              ))}
              {tasks.pending_sources.map((s) => (
                <Link key={s.id} href={s.href} className="flex items-center justify-between rounded border border-surface-border p-2.5 hover:border-teal">
                  <span className="font-medium text-navy">{s.title} ({s.department})</span>
                  <StatusBadge variant="neutral">{s.status}</StatusBadge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Notifications & System Status */}
        <div className="space-y-4">
          <Card className="p-5 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <Bell className="h-4 w-4 text-teal" /> Operational Notifications
            </h2>
            {notifications.length === 0 ? (
              <p className="mt-2 text-ink-muted">No active operational alerts.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {notifications.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-2 rounded border border-surface-border p-2.5">
                    <Link href={n.href} className={`flex-1 ${n.read ? 'text-ink-muted' : 'font-medium text-navy'} hover:text-teal`}>
                      {n.title}
                    </Link>
                    {!n.read && (
                      <button type="button" onClick={() => void handleMarkRead(n.id)} className="text-[11px] text-teal hover:underline">
                        Mark read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {systemStatus && (
            <Card className="p-5 text-xs">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                <ShieldCheck className="h-4 w-4 text-teal" /> Backend System Status
              </h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`h-3.5 w-3.5 ${systemStatus.firebase_admin_initialized ? 'text-emerald-600' : 'text-amber-600'}`} />
                  <span>Firebase Admin: {systemStatus.firebase_admin_initialized ? 'Connected' : 'Dev / In-Memory'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className={`h-3.5 w-3.5 ${systemStatus.shapely_gis_available ? 'text-emerald-600' : 'text-amber-600'}`} />
                  <span>GIS Engine (Shapely): {systemStatus.shapely_gis_available ? 'Ready' : 'Unavailable'}</span>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
