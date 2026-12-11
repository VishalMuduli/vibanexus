'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovSourceRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminGovernmentSourcesPage() {
  const [sources, setSources] = useState<GovSourceRecord[]>([]);
  const [q, setQ] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiClient.adminConnectors.listSources();
      let filtered = list;
      if (q.trim()) {
        const term = q.trim().toLowerCase();
        filtered = filtered.filter(
          (s) =>
            s.source_name.toLowerCase().includes(term) ||
            s.department_name.toLowerCase().includes(term) ||
            s.official_website.toLowerCase().includes(term)
        );
      }
      if (levelFilter) {
        filtered = filtered.filter((s) => s.government_level === levelFilter);
      }
      if (statusFilter) {
        filtered = filtered.filter((s) => s.status === statusFilter);
      }
      setSources(filtered);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load government sources.');
    } finally {
      setLoading(false);
    }
  }, [q, levelFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Manage Government Sources</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Manually register, verify, and manage official government departments, portals, and data sources.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/government-sources/departments">
            <Button variant="outline" size="sm">Departments</Button>
          </Link>
          <Link href="/admin/government-sources/categories">
            <Button variant="outline" size="sm">Categories</Button>
          </Link>
          <Link href="/admin/government-sources/verification">
            <Button variant="outline" size="sm">Verification Queue</Button>
          </Link>
          <Link href="/admin/government-sources/activity">
            <Button variant="outline" size="sm">Activity</Button>
          </Link>
          <Link href="/admin/government-sources/add">
            <Button size="sm">
              <Plus className="mr-1.5 h-4 w-4" /> Register Source
            </Button>
          </Link>
        </div>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 text-xs sm:grid-cols-4">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search source name, department, URL..."
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Government Level"
            className="rounded-md border border-surface-border px-3 py-2"
          >
            <option value="">All Levels</option>
            <option value="central">Central Government</option>
            <option value="state">State Government</option>
            <option value="district">District Administration</option>
            <option value="local">Local</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Status"
            className="rounded-md border border-surface-border px-3 py-2"
          >
            <option value="">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Archived</option>
          </select>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <Search className="mr-1.5 h-3.5 w-3.5" /> Apply Filters
          </Button>
        </div>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading government sources...</p>
      ) : sources.length === 0 ? (
        <EmptyState
          title="No Government Sources Found"
          description="Register an official government source manually to begin verification and resource association."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Source Name</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Official Website</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {sources.map((s) => (
                <tr key={s.source_id}>
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/government-sources/${s.source_id}`} className="hover:text-teal">
                      {s.source_name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{s.department_name}</td>
                  <td className="px-4 py-3">{s.government_level.toUpperCase()}</td>
                  <td className="px-4 py-3">
                    <a href={s.official_website} target="_blank" rel="noreferrer" className="text-teal hover:underline">
                      {s.official_website}
                    </a>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={s.is_published ? 'success' : s.is_verified ? 'teal' : 'neutral'}>
                      {s.is_published ? 'Published' : s.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <Link href={`/admin/government-sources/${s.source_id}`} className="text-navy hover:text-teal">
                        View
                      </Link>
                      <Link href={`/admin/government-sources/${s.source_id}/edit`} className="text-teal hover:underline">
                        Edit
                      </Link>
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
