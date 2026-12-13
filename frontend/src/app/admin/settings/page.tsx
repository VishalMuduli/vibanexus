'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Save, Settings } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError, type DownloadSettingsConfig } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [dlSettings, setDlSettings] = useState<DownloadSettingsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      setDlSettings(await apiClient.downloadVerification.getSettings(token));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load platform settings.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dlSettings) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const savedDl = await apiClient.downloadVerification.updateSettings(dlSettings, token);
      setDlSettings(savedDl);
      setStatusMsg('Platform download verification settings saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save platform settings.');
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
            Configure download verification controls, customer upload limits, and access dedicated settings modules.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {statusMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/admin/upload-settings" className="rounded-lg border border-surface-border bg-white p-4 text-xs hover:border-teal">
          <p className="font-semibold text-navy">Upload Settings</p>
          <p className="mt-1 text-ink-muted">Document formats &amp; size limits</p>
        </Link>
        <Link href="/admin/download-verification/settings" className="rounded-lg border border-surface-border bg-white p-4 text-xs hover:border-teal">
          <p className="font-semibold text-navy">Download Verification</p>
          <p className="mt-1 text-ink-muted">Signed URL expiry &amp; checksum rules</p>
        </Link>
        <Link href="/admin/map-preview-settings" className="rounded-lg border border-surface-border bg-white p-4 text-xs hover:border-teal">
          <p className="font-semibold text-navy">Map Preview Settings</p>
          <p className="mt-1 text-ink-muted">Basemap &amp; preview controls</p>
        </Link>
        <Link href="/admin/system-settings" className="rounded-lg border border-surface-border bg-white p-4 text-xs hover:border-teal">
          <p className="font-semibold text-navy">System Settings</p>
          <p className="mt-1 text-ink-muted">Super Admin security &amp; rate limits</p>
        </Link>
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading settings...</p>
      ) : (
        dlSettings && (
          <form onSubmit={handleSave} className="space-y-4">
            <Card className="grid gap-4 p-5 text-xs sm:grid-cols-2">
              <label className="flex items-center gap-2 font-medium text-navy">
                <input
                  type="checkbox"
                  checked={dlSettings.downloads_enabled}
                  onChange={(e) => setDlSettings({ ...dlSettings, downloads_enabled: e.target.checked })}
                />
                Public Downloads Enabled (Admins always bypass)
              </label>
              <label className="flex items-center gap-2 font-medium text-navy">
                <input
                  type="checkbox"
                  checked={dlSettings.verify_checksum_before_download}
                  onChange={(e) => setDlSettings({ ...dlSettings, verify_checksum_before_download: e.target.checked })}
                />
                Verify SHA-256 Checksum Before Stream
              </label>
              <div>
                <label className="mb-1 block font-medium text-navy">Max Download File Size (MB)</label>
                <input
                  type="number"
                  min={1}
                  value={dlSettings.maximum_file_size_mb}
                  onChange={(e) => setDlSettings({ ...dlSettings, maximum_file_size_mb: Number(e.target.value) || 1 })}
                  className="w-full rounded-md border border-surface-border px-3 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-navy">Signed URL Expiration (seconds)</label>
                <input
                  type="number"
                  min={30}
                  value={dlSettings.signed_url_expiration_seconds}
                  onChange={(e) => setDlSettings({ ...dlSettings, signed_url_expiration_seconds: Number(e.target.value) || 60 })}
                  className="w-full rounded-md border border-surface-border px-3 py-1.5"
                />
              </div>
            </Card>
            <Button type="submit" size="sm" disabled={saving}>
              <Save className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Platform Settings'}
            </Button>
          </form>
        )
      )}
    </div>
  );
}
