'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError, type ResourceCategoryItem } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<ResourceCategoryItem[]>([]);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCategories(await apiClient.listCategories(false));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load resource categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = categories.filter((c) => {
    if (activeFilter === 'active' && !c.is_active) return false;
    if (activeFilter === 'inactive' && c.is_active) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${c.category_name} ${c.slug} ${c.description}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Resource Categories</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Inspect active and inactive geospatial resource categories and display ordering.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="flex flex-wrap gap-3 p-4 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search categories by name, slug, or description..."
          className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <select
          value={activeFilter}
          onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
          aria-label="Filter by status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="all">All Categories</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading categories...</p>
      ) : (
        <DataTable
          data={filtered}
          rowKey={(c) => c.category_id}
          emptyMessage="No categories match the current filters."
          columns={[
            { key: 'order', header: 'Order', render: (c) => <span className="font-mono text-xs">{c.display_order}</span> },
            { key: 'name', header: 'Category', render: (c) => <span className="font-semibold text-navy">{c.category_name}</span> },
            { key: 'slug', header: 'Slug', render: (c) => <span className="font-mono text-xs">{c.slug}</span> },
            { key: 'desc', header: 'Description', render: (c) => <span className="text-xs text-ink-muted">{c.description}</span> },
            {
              key: 'status',
              header: 'Status',
              render: (c) => (
                <StatusBadge variant={c.is_active ? 'success' : 'neutral'}>
                  {c.is_active ? 'Active' : 'Inactive'}
                </StatusBadge>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
