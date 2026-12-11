'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { BoundarySummary } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminBoundariesPage() {
  const [items, setItems] = useState<BoundarySummary[]>([]);
  const [levelFilter, setLevelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBoundaries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.admin.boundaries.list({
        level: levelFilter || undefined,
        status: statusFilter || undefined,
        page_size: 50,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load administrative boundaries.');
    } finally {
      setLoading(false);
    }
  }, [levelFilter, statusFilter]);

  useEffect(() => {
    void loadBoundaries();
  }, [loadBoundaries]);

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await loadBoundaries();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Administrative Boundaries</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manage verified Indian administrative boundaries (States, Districts, Sub-Districts, Blocks, Villages, ULBs).
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/administrative-boundaries/import">
            <Button variant="outline" size="sm">
              <Upload className="mr-1.5 h-4 w-4" /> Import GeoJSON
            </Button>
          </Link>
          <Link href="/admin/administrative-boundaries/add">
            <Button size="sm">
              <Plus className="mr-1.5 h-4 w-4" /> Add Boundary
            </Button>
          </Link>
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Filter by level"
          className="rounded-md border border-surface-border px-3 py-1.5 text-xs"
        >
          <option value="">All Levels</option>
          <option value="state">State</option>
          <option value="union_territory">Union Territory</option>
          <option value="district">District</option>
          <option value="sub_district">Sub-District</option>
          <option value="tahasil">Tahasil</option>
          <option value="block">Block</option>
          <option value="gram_panchayat">Gram Panchayat</option>
          <option value="village">Village</option>
          <option value="ulb">Urban Local Body</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-md border border-surface-border px-3 py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="validated">Validated</option>
          <option value="verified">Verified</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
      </Card>

      {error && <ErrorMessage message={error} onRetry={loadBoundaries} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading boundaries...</p>
      ) : items.length === 0 ? (
        <EmptyState
          title="No Administrative Boundaries Imported"
          description="Import an authorized GeoJSON FeatureCollection or add a verified boundary record to populate the India GIS Explorer."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Level</th>
                <th className="px-4 py-3 font-medium">State / District</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium">Geometry</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((item) => (
                <tr key={item.boundary_id} className="hover:bg-surface-muted/50">
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/administrative-boundaries/${item.boundary_id}`} className="hover:text-teal">
                      {item.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{item.level.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {[item.state_name, item.district_name].filter(Boolean).join(' / ') || '—'}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{item.source_name || '—'}</td>
                  <td className="px-4 py-3">{item.has_geometry ? 'Yes' : 'Metadata only'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      variant={
                        item.status === 'published'
                          ? 'success'
                          : item.status === 'verified'
                            ? 'teal'
                            : 'neutral'
                      }
                    >
                      {item.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {!item.is_verified && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.admin.boundaries.verify(item.boundary_id))}
                        >
                          Verify
                        </Button>
                      )}
                      {item.is_verified && !item.is_published && (
                        <Button
                          size="sm"
                          onClick={() => void runAction(() => apiClient.admin.boundaries.publish(item.boundary_id))}
                        >
                          Publish
                        </Button>
                      )}
                      {item.status !== 'archived' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.admin.boundaries.archive(item.boundary_id))}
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
