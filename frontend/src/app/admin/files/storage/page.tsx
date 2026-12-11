'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { StorageSettingsConfig, StorageSummaryResponse } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminStorageDashboardPage() {
  const [summary, setSummary] = useState<StorageSummaryResponse | null>(null);
  const [settings, setSettings] = useState<StorageSettingsConfig | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [sum, cfg] = await Promise.all([
        apiClient.adminFiles.getStorageSummary(),
        apiClient.adminFiles.getStorageSettings(),
      ]);
      setSummary(sum);
      setSettings(cfg);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load storage summary.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    setMsg(null);
    try {
      setSettings(await apiClient.adminFiles.updateStorageSettings(settings));
      setMsg('Upload & storage limits saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Super Admin required to update limits.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Storage Administration Dashboard</h1>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">Back to Files</Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {msg && <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{msg}</Card>}

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Total Stored Files</p>
            <p className="mt-1 text-2xl font-bold text-navy">{summary.total_files}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Calculated Usage</p>
            <p className="mt-1 text-2xl font-bold text-teal">
              {(summary.total_bytes / (1024 * 1024)).toFixed(2)} MB
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Unverified Files</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{summary.unverified_files}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Storage Provider</p>
            <p className="mt-1 text-sm font-bold text-navy">{summary.storage_provider}</p>
          </Card>
        </div>
      )}

      {settings && (
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">Upload Size & ZIP Security Limits (Super Admin)</h2>
          <form onSubmit={handleSaveSettings} className="mt-3 grid gap-3 sm:grid-cols-4">
            <label className="block">
              <span className="text-ink-muted">Max File Size (MB)</span>
              <input
                type="number"
                value={settings.max_file_size_mb}
                onChange={(e) => setSettings({ ...settings, max_file_size_mb: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-surface-border px-2.5 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-ink-muted">Max ZIP Expansion (MB)</span>
              <input
                type="number"
                value={settings.max_zip_expansion_mb}
                onChange={(e) => setSettings({ ...settings, max_zip_expansion_mb: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-surface-border px-2.5 py-1.5"
              />
            </label>
            <label className="block">
              <span className="text-ink-muted">Max ZIP Entries</span>
              <input
                type="number"
                value={settings.max_zip_entries}
                onChange={(e) => setSettings({ ...settings, max_zip_entries: Number(e.target.value) })}
                className="mt-1 w-full rounded border border-surface-border px-2.5 py-1.5"
              />
            </label>
            <div className="flex items-end">
              <Button type="submit" size="sm" className="w-full">Save Limits</Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
