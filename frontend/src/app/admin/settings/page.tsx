'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Save, Settings } from 'lucide-react';
import { apiClient, ApiClientError, type DownloadSettingsConfig } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { StorageSettingsConfig } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSettingsPage() {
  const { user, role } = useAuth();
  const [storageCfg, setStorageCfg] = useState<StorageSettingsConfig | null>(null);
  const [downloadCfg, setDownloadCfg] = useState<DownloadSettingsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [st, dl] = await Promise.all([
        apiClient.adminFiles.getStorageSettings(token),
        apiClient.downloadVerification.getSettings(token),
      ]);
      setStorageCfg(st);
      setDownloadCfg(dl);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load platform settings.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveDownloadSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!downloadCfg) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = await apiClient.downloadVerification.updateSettings(downloadCfg, token);
      setDownloadCfg(updated);
      setNotice('Download & delivery settings saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save download settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStorageSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storageCfg) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = await apiClient.adminFiles.updateStorageSettings(storageCfg, token);
      setStorageCfg(updated);
      setNotice('Storage configuration saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save storage settings (Super Admin required).');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
            <Settings className="h-5 w-5 text-teal" /> Platform Settings
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Manage download delivery, storage upload limits, and access specialized security, AI, and system settings.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <Link href="/admin/security" className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal">
          Security Monitoring &amp; Settings →
        </Link>
        <Link href="/admin/upload-settings" className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal">
          Customer Upload Settings →
        </Link>
        <Link href="/admin/system-settings" className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal">
          System Settings →
        </Link>
        <Link href="/admin/ai-settings" className="rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal">
          AI Provider Settings →
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {notice && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</Card>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading settings...</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {downloadCfg && (
            <Card className="p-5 text-xs">
              <h2 className="mb-3 text-sm font-semibold text-navy">Download Verification &amp; Limits</h2>
              <form onSubmit={handleSaveDownloadSettings} className="space-y-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={downloadCfg.downloads_enabled}
                    onChange={(e) => setDownloadCfg({ ...downloadCfg, downloads_enabled: e.target.checked })}
                  />
                  <span>Enable Public Resource Downloads</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={downloadCfg.verify_checksum_before_download}
                    onChange={(e) => setDownloadCfg({ ...downloadCfg, verify_checksum_before_download: e.target.checked })}
                  />
                  <span>Verify SHA-256 Checksum Before Streaming</span>
                </label>
                <div>
                  <label className="mb-1 block text-ink-muted">Maximum Download File Size (MB)</label>
                  <input
                    type="number"
                    min={1}
                    value={downloadCfg.maximum_file_size_mb}
                    onChange={(e) => setDownloadCfg({ ...downloadCfg, maximum_file_size_mb: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-surface-border px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-ink-muted">Download Rate Limit (per minute)</label>
                  <input
                    type="number"
                    min={1}
                    value={downloadCfg.rate_limit_per_minute}
                    onChange={(e) => setDownloadCfg({ ...downloadCfg, rate_limit_per_minute: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-surface-border px-3 py-1.5"
                  />
                </div>
                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="mr-1.5 h-3.5 w-3.5" /> Save Download Settings
                </Button>
              </form>
            </Card>
          )}

          {storageCfg && (
            <Card className="p-5 text-xs">
              <h2 className="mb-3 text-sm font-semibold text-navy">Storage &amp; Upload Configuration</h2>
              <form onSubmit={handleSaveStorageSettings} className="space-y-3">
                <div>
                  <label className="mb-1 block text-ink-muted">Max Upload Size (MB)</label>
                  <input
                    type="number"
                    min={1}
                    value={storageCfg.max_file_size_mb}
                    disabled={role !== 'super_admin'}
                    onChange={(e) => setStorageCfg({ ...storageCfg, max_file_size_mb: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-surface-border px-3 py-1.5 disabled:bg-surface-muted"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-ink-muted">Max Files Per Operation</label>
                  <input
                    type="number"
                    min={1}
                    value={storageCfg.max_files_per_operation}
                    disabled={role !== 'super_admin'}
                    onChange={(e) => setStorageCfg({ ...storageCfg, max_files_per_operation: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-surface-border px-3 py-1.5 disabled:bg-surface-muted"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-ink-muted">Max ZIP Expansion (MB)</label>
                  <input
                    type="number"
                    min={1}
                    value={storageCfg.max_zip_expansion_mb}
                    disabled={role !== 'super_admin'}
                    onChange={(e) => setStorageCfg({ ...storageCfg, max_zip_expansion_mb: Number(e.target.value) || 1 })}
                    className="w-full rounded-md border border-surface-border px-3 py-1.5 disabled:bg-surface-muted"
                  />
                </div>
                {role === 'super_admin' ? (
                  <Button type="submit" size="sm" disabled={saving}>
                    <Save className="mr-1.5 h-3.5 w-3.5" /> Save Storage Settings
                  </Button>
                ) : (
                  <p className="text-[11px] text-ink-muted">Super Admin role required to modify storage settings.</p>
                )}
              </form>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
