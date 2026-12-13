'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { UploadCategoryConfig, UploadSettingsConfig } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminUploadSettingsPage() {
  const [config, setConfig] = useState<UploadSettingsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setConfig(await apiClient.uploadConfig.adminGet());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process request. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateCat = (key: string, patch: Partial<UploadCategoryConfig>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [key]: { ...prev.categories[key], ...patch },
        },
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await apiClient.uploadConfig.adminUpdate(config);
      setConfig(updated);
      setMessage('Upload size limits and format rules saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process request. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Customer Document Upload Settings</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Configure maximum file size limits, permitted formats, and category availability. Essential signature and security checks always remain enforced.
        </p>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {message && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{message}</Card>
      )}

      {loading || !config ? (
        <p className="text-xs text-ink-muted">Loading upload settings...</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(config.categories).map(([key, cat]) => (
              <Card key={key} className="p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-navy">{cat.label}</h2>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={cat.enabled}
                      onChange={(e) => updateCat(key, { enabled: e.target.checked })}
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-navy">Max Size (MB)</label>
                    <input
                      type="number"
                      min={0.5}
                      max={25}
                      step={0.5}
                      value={cat.max_size_mb}
                      onChange={(e) => updateCat(key, { max_size_mb: Number(e.target.value) })}
                      className="w-full rounded-md border border-surface-border px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-navy">Max Files</label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={cat.max_files}
                      onChange={(e) => updateCat(key, { max_files: Number(e.target.value) })}
                      className="w-full rounded-md border border-surface-border px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <div className="mt-3">
                  <label className="mb-1 block font-medium text-navy">Allowed Extensions (comma-separated)</label>
                  <input
                    type="text"
                    value={cat.allowed_extensions.join(', ')}
                    onChange={(e) =>
                      updateCat(key, {
                        allowed_extensions: e.target.value
                          .split(',')
                          .map((s) => s.trim().toLowerCase())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-md border border-surface-border px-2.5 py-1.5 font-mono"
                  />
                </div>
              </Card>
            ))}
          </div>

          <Button type="submit" size="sm" disabled={saving}>
            <Save className="mr-1.5 h-4 w-4" />
            {saving ? 'Saving...' : 'Save Upload Settings'}
          </Button>
        </form>
      )}
    </div>
  );
}
