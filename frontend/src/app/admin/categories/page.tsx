'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError, type ResourceCategoryItem } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminCategoriesPage() {
  const { user, loading: authLoading } = useAuth();
  const [categories, setCategories] = useState<ResourceCategoryItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setError('Category name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.createCategory(
        { category_name: newName.trim(), description: newDesc.trim() || undefined, is_active: true },
        token
      );
      setNewName('');
      setNewDesc('');
      setStatusMsg('Category created successfully.');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create category.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat: ResourceCategoryItem) => {
    if (authLoading || !user) return;
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      await apiClient.updateCategory(cat.category_id, { is_active: !cat.is_active }, token);
      setStatusMsg(`Category "${cat.category_name}" ${!cat.is_active ? 'activated' : 'deactivated'}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update category.');
    }
  };

  const filtered = categories.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${c.category_name} ${c.slug} ${c.description || ''}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Resource Category Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Create, search, and toggle geospatial resource categories across the public catalogue.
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

      <Card className="p-4 text-xs">
        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New category name (e.g. Bathymetry Data)"
            className="min-w-[200px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description (optional)"
            className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
          />
          <Button type="submit" size="sm" disabled={saving}>
            <Plus className="mr-1 h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Add Category'}
          </Button>
        </form>
      </Card>

      <Card className="p-4 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search categories by name or slug..."
          className="w-full rounded-md border border-surface-border px-3 py-1.5"
        />
      </Card>

      <DataTable
        data={filtered}
        rowKey={(c) => c.category_id}
        emptyMessage={loading ? 'Loading categories...' : 'No categories match your search.'}
        columns={[
          {
            key: 'name',
            header: 'Category',
            render: (c) => (
              <div>
                <p className="font-semibold text-navy">{c.category_name}</p>
                {c.description && <p className="text-[11px] text-ink-muted">{c.description}</p>}
              </div>
            ),
          },
          { key: 'slug', header: 'Slug', render: (c) => <span className="font-mono text-xs">{c.slug}</span> },
          {
            key: 'status',
            header: 'Status',
            render: (c) => (
              <StatusBadge variant={c.is_active ? 'success' : 'neutral'}>
                {c.is_active ? 'Active' : 'Inactive'}
              </StatusBadge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (c) => (
              <Button size="sm" variant="outline" onClick={() => void handleToggleActive(c)}>
                {c.is_active ? 'Deactivate' : 'Activate'}
              </Button>
            ),
          },
        ]}
      />
    </div>
  );
}
