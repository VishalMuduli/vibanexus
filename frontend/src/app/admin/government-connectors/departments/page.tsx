'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DepartmentRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminDepartmentsPage() {
  const [items, setItems] = useState<DepartmentRecord[]>([]);
  const [name, setName] = useState('');
  const [ministry, setMinistry] = useState('');
  const [level, setLevel] = useState('central');
  const [stateName, setStateName] = useState('');
  const [website, setWebsite] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listDepartments());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load departments.');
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
      await apiClient.adminConnectors.createDepartment({
        name: name.trim(),
        parent_ministry: ministry.trim() || undefined,
        government_level: level,
        state: stateName.trim() || undefined,
        official_website: website.trim() || undefined,
      });
      setName('');
      setMinistry('');
      setStateName('');
      setWebsite('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create department.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Government Departments</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Add Government Department</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Department Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            value={ministry}
            onChange={(e) => setMinistry(e.target.value)}
            placeholder="Parent Ministry / Organization"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="rounded-md border border-surface-border px-3 py-2"
          >
            <option value="central">Central</option>
            <option value="state">State</option>
            <option value="district">District</option>
            <option value="local">Local</option>
          </select>
          <input
            type="text"
            value={stateName}
            onChange={(e) => setStateName(e.target.value)}
            placeholder="State (if applicable)"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="Official Website URL"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Adding...' : 'Add Department'}
          </Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState title="No Departments Registered" description="Manually add an official government department above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((d) => (
                <tr key={d.department_id}>
                  <td className="px-4 py-3 font-medium text-navy">{d.name}</td>
                  <td className="px-4 py-3">{d.government_level.toUpperCase()}</td>
                  <td className="px-4 py-3 text-ink-muted">{d.state || d.country}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={d.is_active ? 'success' : 'neutral'}>
                      {d.is_active ? 'Active' : 'Inactive'}
                    </StatusBadge>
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
