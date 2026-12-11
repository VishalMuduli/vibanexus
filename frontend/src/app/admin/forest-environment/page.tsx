'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ForestEnvDashboardStats, ForestEnvDatasetRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminForestEnvironmentPage() {
  const [stats, setStats] = useState<ForestEnvDashboardStats | null>(null);
  const [datasets, setDatasets] = useState<ForestEnvDatasetRecord[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, res] = await Promise.all([
        apiClient.adminForestEnvironment.getStats(),
        apiClient.adminForestEnvironment.listDatasets({
          environment_category: categoryFilter || undefined,
          page_size: 50,
        }),
      ]);
      setStats(st);
      setDatasets(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load Forest & Environment admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed (Super Admin required for verify/publish/archive).');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Forest & Environment Data Management</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manually register, upload, validate, verify, and publish forest boundaries, LULC, forest cover, protected areas, and environmental datasets.
          </p>
        </div>
        <Link href="/admin/forest-environment/add">
          <Button size="sm">
            <Plus className="mr-1.5 h-4 w-4" /> Register Dataset
          </Button>
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Total Datasets</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.total_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Published</p>
            <p className="mt-1 text-2xl font-bold text-teal">{stats.published_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Forest Boundaries</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.forest_boundary_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">LULC / Forest Cover</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.lulc_datasets + stats.forest_cover_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Protected Areas</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.protected_area_datasets}</p>
          </Card>
        </div>
      )}

      <Card className="p-4">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="rounded-md border border-surface-border px-3 py-1.5 text-xs"
        >
          <option value="">All Forest & Environment Categories</option>
          <option value="forest_boundaries">Forest Boundaries</option>
          <option value="forest_cover">Forest Cover & Density</option>
          <option value="lulc">Land Use / Land Cover</option>
          <option value="protected_areas">Protected Areas</option>
          <option value="wildlife_biodiversity">Wildlife & Biodiversity</option>
          <option value="environmental_data">Environmental Monitoring</option>
          <option value="water_wetlands">Water Bodies & Wetlands</option>
          <option value="coastal_mangrove">Coastal & Mangrove Areas</option>
        </select>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading datasets...</p>
      ) : datasets.length === 0 ? (
        <EmptyState
          title="No Forest & Environment Datasets Registered"
          description="Register a verified forest boundary, forest cover, LULC, or protected area dataset above."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">State / Division</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {datasets.map((ds) => (
                <tr key={ds.resource_id}>
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/forest-environment/${ds.resource_id}/versions`} className="hover:text-teal">
                      {ds.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{ds.environment_category_label}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {[ds.state, ds.forest_division].filter(Boolean).join(' / ') || 'India'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={ds.resource_status === 'published' ? 'success' : ds.verification_status === 'verified' ? 'teal' : 'neutral'}>
                      {ds.resource_status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {ds.verification_status !== 'verified' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.adminForestEnvironment.verifyDataset(ds.resource_id))}
                        >
                          Verify
                        </Button>
                      )}
                      {ds.verification_status === 'verified' && ds.resource_status !== 'published' && (
                        <Button
                          size="sm"
                          onClick={() => void runAction(() => apiClient.adminForestEnvironment.publishDataset(ds.resource_id))}
                        >
                          Publish
                        </Button>
                      )}
                      {ds.resource_status !== 'archived' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.adminForestEnvironment.archiveDataset(ds.resource_id))}
                        >
                          Archive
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
