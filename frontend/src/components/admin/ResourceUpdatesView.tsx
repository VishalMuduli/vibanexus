'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCircle2, History, PlusCircle, RefreshCw, RotateCcw, Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  apiClient,
  type ResourceUpdateRecordItem,
  type ResourceUpdateSettingsConfig,
  type TrackedResourceVersionItem,
} from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

export type UpdatesTab =
  | 'all'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'history'
  | 'versions'
  | 'verification'
  | 'settings';

const TABS: Array<{ id: UpdatesTab; label: string; href: string }> = [
  { id: 'all', label: 'All Updates', href: '/admin/resource-updates' },
  { id: 'pending', label: 'Pending', href: '/admin/resource-updates/pending' },
  { id: 'verification', label: 'Verification', href: '/admin/resource-updates/verification' },
  { id: 'approved', label: 'Approved / Published', href: '/admin/resource-updates/approved' },
  { id: 'rejected', label: 'Rejected', href: '/admin/resource-updates/rejected' },
  { id: 'history', label: 'History', href: '/admin/resource-updates/history' },
  { id: 'versions', label: 'Versions', href: '/admin/resource-updates/versions' },
  { id: 'settings', label: 'Settings', href: '/admin/resource-updates/settings' },
];

export function ResourceUpdatesView({ activeTab = 'all' }: { activeTab?: UpdatesTab }) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [updates, setUpdates] = useState<ResourceUpdateRecordItem[]>([]);
  const [versions, setVersions] = useState<TrackedResourceVersionItem[]>([]);
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [notifications, setNotifications] = useState<Array<{ notification_id: string; title: string; message: string; created_at: string }>>([]);
  const [settings, setSettings] = useState<ResourceUpdateSettingsConfig | null>(null);

  // Create Update form
  const [showForm, setShowForm] = useState(false);
  const [resId, setResId] = useState('');
  const [updateType, setUpdateType] = useState('metadata_update');
  const [newVersion, setNewVersion] = useState('2.0');
  const [desc, setDesc] = useState('');
  const [reason, setReason] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [resList, notifs] = await Promise.all([
        apiClient.admin.listResources({ page_size: 100 }, token).catch(() => ({ items: [] as CatalogueResource[] })),
        apiClient.resourceUpdates.listNotifications(token).catch(() => []),
      ]);
      setResources(resList.items);
      if (resList.items[0] && !resId) setResId(resList.items[0].id);
      setNotifications(notifs);

      if (activeTab === 'versions') {
        setVersions(await apiClient.resourceUpdates.listVersions(undefined, token));
      } else if (activeTab === 'settings') {
        setSettings(await apiClient.resourceUpdates.getSettings(token));
      } else {
        const approvalMap: Record<string, string | undefined> = {
          pending: 'pending_approval',
          approved: 'published',
          rejected: 'rejected',
        };
        const res = await apiClient.resourceUpdates.list(
          {
            approval_status: approvalMap[activeTab],
            verification_status: activeTab === 'verification' ? 'pending_verification' : undefined,
          },
          token
        );
        setUpdates(res.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resource updates.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, resId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resId) return;
    setSubmitting(true);
    setError(null);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const meta: Record<string, unknown> = {};
      if (newTitle.trim()) meta.title = newTitle.trim();
      const created = await apiClient.resourceUpdates.create(
        {
          resource_id: resId,
          update_type: updateType,
          new_version: newVersion.trim(),
          update_description: desc.trim(),
          update_reason: reason.trim() || undefined,
          updated_metadata: meta,
        },
        token
      );
      setMsg(`Update ${created.update_id} submitted for verification.`);
      setShowForm(false);
      setDesc('');
      setReason('');
      setNewTitle('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit update.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (updateId: string, action: 'verify' | 'approve' | 'reject') => {
    setError(null);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (action === 'verify') {
        const u = await apiClient.resourceUpdates.verify(updateId, token);
        setMsg(`Verification status: ${u.verification_status}`);
      } else if (action === 'approve') {
        await apiClient.resourceUpdates.approve(updateId, { publish_immediately: true }, token);
        setMsg(`Update ${updateId} approved and published.`);
      } else {
        await apiClient.resourceUpdates.reject(updateId, 'Rejected during review.', token);
        setMsg(`Update ${updateId} rejected.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleRestore = async (resourceId: string, versionId: string) => {
    setError(null);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const restored = await apiClient.resourceUpdates.restoreVersion(resourceId, versionId, token);
      setMsg(`Restored version as ${restored.version_number} (${restored.version_id}).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Version restoration failed.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const token = (await user?.getIdToken()) || undefined;
      setSettings(await apiClient.resourceUpdates.updateSettings(settings, token));
      setMsg('Resource update settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Resource Update Tracking &amp; Versioning</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Track metadata &amp; file changes, verify updates, manage approvals, and restore previous published versions.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3 py-2 text-xs font-medium text-white hover:bg-navy-light"
          >
            <PlusCircle className="h-3.5 w-3.5" /> Register Update
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-surface-border pb-3">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              t.id === activeTab ? 'bg-navy text-white' : 'bg-white text-ink-muted hover:bg-surface-muted hover:text-navy'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {msg ? <div className="rounded-md border border-teal/30 bg-teal/5 px-4 py-2.5 text-xs font-medium text-navy">{msg}</div> : null}
      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      {showForm ? (
        <Card className="p-5 text-xs">
          <h2 className="mb-3 text-sm font-semibold text-navy">Register New Resource Update</h2>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Resource *</label>
              <select value={resId} onChange={(e) => setResId(e.target.value)} required className="w-full rounded border border-surface-border px-3 py-2">
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>{r.title} ({r.id})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Update Type</label>
              <select value={updateType} onChange={(e) => setUpdateType(e.target.value)} className="w-full rounded border border-surface-border px-3 py-2">
                <option value="metadata_update">Metadata Update</option>
                <option value="file_replacement">File Replacement</option>
                <option value="file_addition">File Addition</option>
                <option value="coverage_update">Coverage Update</option>
                <option value="crs_update">CRS Update</option>
                <option value="new_version">New Version</option>
                <option value="correction">Correction</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">New Version *</label>
              <input type="text" required value={newVersion} onChange={(e) => setNewVersion(e.target.value)} className="w-full rounded border border-surface-border px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Updated Title (Optional)</label>
              <input type="text" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Leave blank to keep existing" className="w-full rounded border border-surface-border px-3 py-2" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-navy">Update Description *</label>
              <textarea rows={2} required value={desc} onChange={(e) => setDesc(e.target.value)} className="w-full rounded border border-surface-border px-3 py-2" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-navy">Reason for Update</label>
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded border border-surface-border px-3 py-2" />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" disabled={submitting} className="rounded-md bg-navy px-4 py-2 font-medium text-white hover:bg-navy-light">
                {submitting ? 'Submitting...' : 'Submit Update'}
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      {loading ? <LoadingSkeleton count={3} /> : null}

      {!loading && activeTab === 'versions' ? (
        <Card className="p-5 text-xs">
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold text-navy">Resource Version History ({versions.length})</h2>
          </div>
          {versions.length === 0 ? (
            <EmptyState title="No published versions yet" description="Approved resource updates will record preserved version snapshots here." />
          ) : (
            <div className="space-y-2">
              {versions.map((v) => (
                <div key={v.version_id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-surface-border px-3 py-2">
                  <div>
                    <p className="font-semibold text-navy">
                      {v.resource_id} · v{v.version_number} <StatusBadge variant="navy">{v.publication_status}</StatusBadge>
                    </p>
                    <p className="text-ink-muted">{v.version_description} · {new Date(v.created_at).toLocaleString()}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRestore(v.resource_id, v.version_id)}
                    className="inline-flex items-center gap-1 rounded border border-surface-border px-2.5 py-1 font-medium text-navy hover:border-teal"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore Version
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {!loading && activeTab === 'settings' && settings ? (
        <Card className="p-6 text-xs">
          <div className="mb-4 flex items-center gap-2">
            <Settings className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-semibold text-navy">Update &amp; Versioning Settings</h2>
          </div>
          <form onSubmit={handleSaveSettings} className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2 font-medium text-navy">
              <input type="checkbox" checked={settings.versioning_enabled} onChange={(e) => setSettings({ ...settings, versioning_enabled: e.target.checked })} />
              Preserve Immutable Version History
            </label>
            <label className="flex items-center gap-2 font-medium text-navy">
              <input type="checkbox" checked={settings.manual_verification_required} onChange={(e) => setSettings({ ...settings, manual_verification_required: e.target.checked })} />
              Require Verification Before Approval
            </label>
            <label className="flex items-center gap-2 font-medium text-navy">
              <input type="checkbox" checked={settings.in_app_notifications_enabled} onChange={(e) => setSettings({ ...settings, in_app_notifications_enabled: e.target.checked })} />
              Enable In-App Admin Notifications
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-md bg-navy px-4 py-2 font-medium text-white hover:bg-navy-light">
                Save Update Settings
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      {!loading && activeTab !== 'versions' && activeTab !== 'settings' ? (
        <Card className="p-5 text-xs">
          <h2 className="mb-3 text-sm font-semibold text-navy">Resource Updates ({updates.length})</h2>
          {updates.length === 0 ? (
            <EmptyState title="No resource updates recorded" description="Register a resource update above to track metadata and file changes." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                  <tr>
                    <th className="px-3 py-2">Update ID</th>
                    <th className="px-3 py-2">Resource</th>
                    <th className="px-3 py-2">Version</th>
                    <th className="px-3 py-2">Verification</th>
                    <th className="px-3 py-2">Approval</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {updates.map((u) => (
                    <tr key={u.update_id}>
                      <td className="px-3 py-2 font-mono text-[11px] text-navy">
                        <Link href={`/admin/resource-updates/${u.update_id}`} className="hover:underline">
                          {u.update_id}
                        </Link>
                      </td>
                      <td className="px-3 py-2 font-medium text-navy">{u.resource_title || u.resource_id}</td>
                      <td className="px-3 py-2">{u.previous_version} &rarr; {u.new_version}</td>
                      <td className="px-3 py-2"><StatusBadge variant={u.verification_status === 'verification_passed' ? 'success' : 'warning'}>{u.verification_status}</StatusBadge></td>
                      <td className="px-3 py-2"><StatusBadge variant={u.approval_status === 'published' ? 'success' : 'navy'}>{u.approval_status}</StatusBadge></td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => void handleAction(u.update_id, 'verify')} className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 hover:border-teal">
                            <ShieldCheck className="h-3 w-3" /> Verify
                          </button>
                          {u.approval_status !== 'published' ? (
                            <button type="button" onClick={() => void handleAction(u.update_id, 'approve')} className="inline-flex items-center gap-1 rounded bg-navy px-2 py-1 text-white">
                              <CheckCircle2 className="h-3 w-3" /> Approve &amp; Publish
                            </button>
                          ) : null}
                          <Link href={`/admin/resource-updates/${u.update_id}`} className="rounded border border-surface-border px-2 py-1 text-teal hover:underline">
                            Inspect
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {notifications.length > 0 ? (
        <Card className="p-4 text-xs">
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-navy">
            <Bell className="h-3.5 w-3.5 text-teal" /> Recent Update Notifications
          </div>
          <ul className="space-y-1 text-ink-muted">
            {notifications.slice(0, 5).map((n) => (
              <li key={n.notification_id}>
                <strong className="text-navy">{n.title}:</strong> {n.message}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
