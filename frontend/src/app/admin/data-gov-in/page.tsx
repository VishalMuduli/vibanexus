'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DataGovInDashboardStats, DataGovInDatasetRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminDataGovInPage() {
  const [stats, setStats] = useState<DataGovInDashboardStats | null>(null);
  const [datasets, setDatasets] = useState<DataGovInDatasetRecord[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, res] = await Promise.all([
        apiClient.adminDataGovIn.getStats(),
        apiClient.adminDataGovIn.listDatasets({ q: q.trim() || undefined, page_size: 50 }),
      ]);
      setStats(st);
      setDatasets(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load Data.gov.in admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [q]);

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
          <h1 className="text-2xl font-bold text-navy">Data.gov.in Open Data Management</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manually register, upload, verify, and publish official datasets from Data.gov.in.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/data-gov-in/bulk-import">
            <Button variant="outline" size="sm">
              <Upload className="mr-1.5 h-4 w-4" /> Bulk Metadata Import
            </Button>
          </Link>
          <Link href="/admin/data-gov-in/add">
            <Button size="sm">
              <Plus className="mr-1.5 h-4 w-4" /> Register Dataset
            </Button>
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {stats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Total Registered</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.total_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Published</p>
            <p className="mt-1 text-2xl font-bold text-teal">{stats.published_datasets}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Draft / Pending</p>
            <p className="mt-1 text-2xl font-bold text-navy">
              {stats.draft_datasets + stats.pending_verification}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-ink-muted">Uploaded Files</p>
            <p className="mt-1 text-2xl font-bold text-navy">{stats.total_uploaded_files}</p>
          </Card>
        </div>
      )}

      <Card className="p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search registered Data.gov.in datasets..."
            className="flex-1 rounded-md border border-surface-border px-3 py-1.5 text-xs"
          />
          <Button type="submit" size="sm" variant="outline">
            Search
          </Button>
        </form>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading datasets...</p>
      ) : datasets.length === 0 ? (
        <EmptyState
          title="No Data.gov.in Datasets Registered"
          description="Manually register a dataset from Data.gov.in or import structured metadata via Bulk Import."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {datasets.map((ds) => (
                <tr key={ds.dataset_id}>
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/data-gov-in/${ds.dataset_id}/versions`} className="hover:text-teal">
                      {ds.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{ds.dataset_category}</td>
                  <td className="px-4 py-3">{ds.file_format}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      variant={
                        ds.resource_status === 'published'
                          ? 'success'
                          : ds.verification_status === 'verified'
                            ? 'teal'
                            : 'neutral'
                      }
                    >
                      {ds.resource_status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {ds.verification_status !== 'verified' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.adminDataGovIn.verifyDataset(ds.dataset_id))}
                        >
                          Verify
                        </Button>
                      )}
                      {ds.verification_status === 'verified' && ds.resource_status !== 'published' && (
                        <Button
                          size="sm"
                          onClick={() => void runAction(() => apiClient.adminDataGovIn.publishDataset(ds.dataset_id))}
                        >
                          Publish
                        </Button>
                      )}
                      {ds.resource_status !== 'archived' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void runAction(() => apiClient.adminDataGovIn.archiveDataset(ds.dataset_id))}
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
