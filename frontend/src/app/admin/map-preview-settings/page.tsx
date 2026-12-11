'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { MapPreviewGlobalSettings } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminMapPreviewSettingsPage() {
  const [settings, setSettings] = useState<MapPreviewGlobalSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSettings(await apiClient.adminMapPreview.getSettings());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load map preview settings.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const updated = await apiClient.adminMapPreview.updateSettings(settings);
      setSettings(updated);
      setSavedMsg('Map preview configuration saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return (
      <div className="space-y-4">
        {error ? <ErrorMessage message={error} onRetry={load} /> : <p className="text-sm text-ink-muted">Loading settings...</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Interactive Map Preview Settings</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Configure global CRS, feature limits, file-size limits, caching, and public preview permissions.
        </p>
      </div>

      {error && <ErrorMessage message={error} />}
      {savedMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{savedMsg}</Card>
      )}

      <Card className="p-6">
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Default Display CRS</label>
              <input
                type="text"
                value={settings.default_crs}
                onChange={(e) => setSettings({ ...settings, default_crs: e.target.value })}
                className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Default Zoom Level</label>
              <input
                type="number"
                min={1}
                max={18}
                value={settings.default_zoom}
                onChange={(e) => setSettings({ ...settings, default_zoom: Number(e.target.value) })}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Max Preview File Size (MB)</label>
              <input
                type="number"
                min={1}
                max={500}
                value={settings.max_preview_file_mb}
                onChange={(e) => setSettings({ ...settings, max_preview_file_mb: Number(e.target.value) })}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Max Features Per Response</label>
              <input
                type="number"
                min={50}
                max={10000}
                value={settings.max_features_per_response}
                onChange={(e) => setSettings({ ...settings, max_features_per_response: Number(e.target.value) })}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-navy">
              <input
                type="checkbox"
                checked={settings.public_preview_enabled}
                onChange={(e) => setSettings({ ...settings, public_preview_enabled: e.target.checked })}
              />
              Enable public interactive map preview for published datasets
            </label>
            <label className="flex items-center gap-2 text-navy">
              <input
                type="checkbox"
                checked={settings.export_enabled}
                onChange={(e) => setSettings({ ...settings, export_enabled: e.target.checked })}
              />
              Enable map image / layout export integration
            </label>
            <label className="flex items-center gap-2 text-navy">
              <input
                type="checkbox"
                checked={settings.cache_enabled}
                onChange={(e) => setSettings({ ...settings, cache_enabled: e.target.checked })}
              />
              Enable preview asset caching
            </label>
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Preview Settings'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
