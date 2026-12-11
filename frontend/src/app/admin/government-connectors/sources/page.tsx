'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovSourceRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminGovSourcesPage() {
  const [items, setItems] = useState<GovSourceRecord[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [officialWebsite, setOfficialWebsite] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [licence, setLicence] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listSources());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load government sources.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.adminConnectors.createSource({
        source_name: sourceName.trim(),
        department_name: departmentName.trim(),
        official_website: officialWebsite.trim(),
        source_url: sourceUrl.trim(),
        licence: licence.trim() || undefined,
      });
      setSourceName('');
      setDepartmentName('');
      setOfficialWebsite('');
      setSourceUrl('');
      setLicence('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create source.');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Operation failed (Super Admin required for verify/publish).');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Manual Government Data Sources</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Register Government Data Source</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <input
            type="text"
            required
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            placeholder="Source Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            required
            value={departmentName}
            onChange={(e) => setDepartmentName(e.target.value)}
            placeholder="Government Department *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={officialWebsite}
            onChange={(e) => setOfficialWebsite(e.target.value)}
            placeholder="Official Website URL *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="Direct Source / Catalogue URL *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            value={licence}
            onChange={(e) => setLicence(e.target.value)}
            placeholder="Licence / Usage Terms"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving...' : 'Register Draft Source'}
          </Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState title="No Government Sources Registered" description="Manually register an official source above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Source Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((s) => (
                <tr key={s.source_id}>
                  <td className="px-4 py-3 font-medium text-navy">{s.source_name}</td>
                  <td className="px-4 py-3">{s.department_name}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={s.is_published ? 'success' : s.is_verified ? 'teal' : 'neutral'}>
                      {s.is_published ? 'Published' : s.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {!s.is_verified && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.adminConnectors.verifySource(s.source_id))}
                        >
                          Verify
                        </Button>
                      )}
                      {s.is_verified && !s.is_published && (
                        <Button
                          size="sm"
                          onClick={() => void runAction(() => apiClient.adminConnectors.publishSource(s.source_id))}
                        >
                          Publish
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
