'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SourceCategoryRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSourceCategoriesPage() {
  const [items, setItems] = useState<SourceCategoryRecord[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminGovSources.listCategories());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load source categories.');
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
      await apiClient.adminGovSources.createCategory({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      setName('');
      setDescription('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Create failed (Super Admin required).');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiClient.adminGovSources.deleteCategory(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Government Source Categories</h1>
        <Link href="/admin/government-sources" className="text-xs font-medium text-teal hover:underline">
          Back to Government Sources
        </Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      <Card className="p-5">
        <form onSubmit={handleCreate} className="grid gap-3 text-xs sm:grid-cols-3">
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Category Name *" className="rounded-md border border-surface-border px-3 py-2" />
          <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="rounded-md border border-surface-border px-3 py-2" />
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Adding...' : 'Add Category'}</Button>
        </form>
      </Card>
      {items.length === 0 ? (
        <EmptyState title="No Source Categories" description="Add classification categories above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((c) => (
                <tr key={c.category_id}>
                  <td className="px-4 py-3 font-medium text-navy">{c.name}</td>
                  <td className="px-4 py-3 text-ink-muted">{c.description || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => void handleDelete(c.category_id)} className="text-red-600 hover:underline">
                      Delete
                    </button>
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
