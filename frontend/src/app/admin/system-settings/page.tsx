'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { AdminSystemStatus } from '@/types';

interface SecuritySettingsState {
  rate_limit_configuration: Record<string, number>;
  log_retention_policy: Record<string, number>;
  [key: string]: unknown;
}

function AdminSystemSettingsContent() {
  const { user, loading: authLoading } = useAuth();
  const [sysStatus, setSysStatus] = useState<AdminSystemStatus | null>(null);
  const [secSettings, setSecSettings] = useState<SecuritySettingsState | null>(null);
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
      const [st, sec] = await Promise.all([
        apiClient.adminDashboard.getSystemStatus(token),
        apiClient.adminSecurity.getSettings(token) as unknown as Promise<SecuritySettingsState>,
      ]);
      setSysStatus(st);
      setSecSettings(sec);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load system settings.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secSettings) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = (await apiClient.adminSecurity.updateSettings(secSettings, token)) as unknown as SecuritySettingsState;
      setSecSettings(updated);
      setStatusMsg('System security & rate-limit settings saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save system settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
            <ShieldCheck className="h-5 w-5 text-teal" /> System Settings (Super Admin)
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Configure API rate limits, log retention policies, and monitor backend/Firebase connectivity.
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

      {sysStatus && (
        <Card className="grid gap-3 p-5 text-xs sm:grid-cols-3">
          <div>
            <span className="text-ink-muted">Firebase Admin</span>
            <p className="font-semibold text-navy">{sysStatus.firebase_admin_initialized ? 'Initialized' : 'Fallback / Dev'}</p>
          </div>
          <div>
            <span className="text-ink-muted">GIS Engine (Shapely)</span>
            <p className="font-semibold text-navy">{sysStatus.shapely_gis_available ? 'Available' : 'Unavailable'}</p>
          </div>
          <div>
            <span className="text-ink-muted">AI Assistant</span>
            <p className="font-semibold text-navy">{sysStatus.ai_enabled ? sysStatus.ai_provider : 'Disabled'}</p>
          </div>
        </Card>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading security configuration...</p>
      ) : (
        secSettings && (
          <form onSubmit={handleSave} className="space-y-4">
            <Card className="grid gap-4 p-5 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(secSettings.rate_limit_configuration || {}).map(([key, val]) => (
                <div key={key}>
                  <label className="mb-1 block font-medium text-navy">{key.replace(/_/g, ' ')}</label>
                  <input
                    type="number"
                    min={1}
                    value={val}
                    onChange={(e) =>
                      setSecSettings({
                        ...secSettings,
                        rate_limit_configuration: {
                          ...secSettings.rate_limit_configuration,
                          [key]: Number(e.target.value) || 1,
                        },
                      })
                    }
                    className="w-full rounded-md border border-surface-border px-3 py-1.5"
                  />
                </div>
              ))}
            </Card>
            <Button type="submit" size="sm" disabled={saving}>
              <Save className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save System Settings'}
            </Button>
          </form>
        )
      )}
    </div>
  );
}

export default function AdminSystemSettingsPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <AdminSystemSettingsContent />
    </RequireAuth>
  );
}
