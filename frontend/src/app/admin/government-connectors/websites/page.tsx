'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { WebsiteRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminWebsitesPage() {
  const [items, setItems] = useState<WebsiteRecord[]>([]);
  const [title, setTitle] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [officialUrl, setOfficialUrl] = useState('');
  const [category, setCategory] = useState('GIS and mapping portal');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listWebsites());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load websites.');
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
      await apiClient.adminConnectors.createWebsite({
        title: title.trim(),
        department_name: departmentName.trim(),
        official_url: officialUrl.trim(),
        category,
      });
      setTitle('');
      setDepartmentName('');
      setOfficialUrl('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register official website.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async (id: string) => {
    setError(null);
    try {
      await apiClient.adminConnectors.verifyWebsite(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification requires Super Admin privileges.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Official Government Websites</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Register Official Website</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Website Title *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            required
            value={departmentName}
            onChange={(e) => setDepartmentName(e.target.value)}
            placeholder="Department Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={officialUrl}
            onChange={(e) => setOfficialUrl(e.target.value)}
            placeholder="Official Website URL (https://...) *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-surface-border px-3 py-2"
          >
            <option value="Government department">Government department</option>
            <option value="GIS and mapping portal">GIS and mapping portal</option>
            <option value="Land and revenue department">Land and revenue department</option>
            <option value="Forest and environment department">Forest and environment department</option>
            <option value="Survey and mapping department">Survey and mapping department</option>
            <option value="Satellite and remote sensing portal">Satellite and remote sensing portal</option>
            <option value="Water resources department">Water resources department</option>
          </select>
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Registering...' : 'Register Website'}
          </Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState title="No Official Websites Registered" description="Register an official government portal above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">URL</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((w) => (
                <tr key={w.website_id}>
                  <td className="px-4 py-3 font-medium text-navy">{w.title}</td>
                  <td className="px-4 py-3">{w.department_name}</td>
                  <td className="px-4 py-3">
                    <a href={w.official_url} target="_blank" rel="noreferrer" className="text-teal hover:underline">
                      {w.official_url}
                    </a>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={w.is_verified ? 'success' : 'neutral'}>{w.status}</StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!w.is_verified && (
                      <Button size="sm" variant="outline" onClick={() => void handleVerify(w.website_id)}>
                        Verify & Publish
                      </Button>
                    )}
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
