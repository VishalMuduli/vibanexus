'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminFilesPage() {
  const { user, loading: authLoading } = useAuth();
  const [files, setFiles] = useState<ResourceFileRecord[]>([]);
  const [formatFilter, setFormatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'largest'>('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      setFiles(
        await apiClient.adminFiles.list(
          {
            format: formatFilter || undefined,
            status: statusFilter || undefined,
          },
          token
        )
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load stored files.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, formatFilter, statusFilter, user]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">File Upload & Storage Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Manage uploaded GIS datasets, Shapefile ZIP packages, rasters, documents, checksums, and verification states.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/files/storage">
            <Button variant="outline" size="sm">Storage Dashboard</Button>
          </Link>
          <Link href="/admin/files/verification">
            <Button variant="outline" size="sm">Verification Queue</Button>
          </Link>
          <Link href="/admin/files/history">
            <Button variant="outline" size="sm">Upload History</Button>
          </Link>
          <Link href="/admin/files/upload">
            <Button size="sm">
              <Upload className="mr-1.5 h-4 w-4" /> Upload Files
            </Button>
          </Link>
        </div>
      </div>

      <Card className="flex flex-wrap gap-3 p-4 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by filename, resource ID, or uploader..."
          className="min-w-[200px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <select
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
          aria-label="Filter by format"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Formats</option>
          <option value="GEOJSON">GeoJSON</option>
          <option value="ZIP">ZIP / Shapefile</option>
          <option value="KMZ">KMZ</option>
          <option value="GEOTIFF">GeoTIFF</option>
          <option value="PDF">PDF</option>
          <option value="CSV">CSV</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Statuses</option>
          <option value="verification_required">Verification Required</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'largest')}
          aria-label="Sort files"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="largest">Largest First</option>
        </select>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading files...</p>
      ) : files.length === 0 ? (
        <EmptyState title="No Files Uploaded Yet" description="Upload an authorized GIS or document file and associate it with a catalogue resource." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Filename</th>
                <th className="px-4 py-3">Resource ID</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Validation</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {files
                .filter((f) => {
                  const q = searchQuery.trim().toLowerCase();
                  if (!q) return true;
                  return `${f.original_filename} ${f.resource_id || ''} ${f.uploaded_by || ''} ${f.file_id}`.toLowerCase().includes(q);
                })
                .sort((a, b) => {
                  if (sortOrder === 'largest') return (b.file_size_bytes || 0) - (a.file_size_bytes || 0);
                  const ta = new Date(a.uploaded_at || 0).getTime();
                  const tb = new Date(b.uploaded_at || 0).getTime();
                  return sortOrder === 'oldest' ? ta - tb : tb - ta;
                })
                .map((f) => (
                <tr key={f.file_id}>
                  <td className="px-4 py-3 font-medium text-navy">
                    <Link href={`/admin/files/${f.file_id}`} className="hover:text-teal">
                      {f.original_filename}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{f.resource_id}</td>
                  <td className="px-4 py-3">{f.detected_format}</td>
                  <td className="px-4 py-3 font-mono">{Math.max(1, Math.round(f.file_size_bytes / 1024))} KB</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={f.validation_status === 'valid' ? 'success' : 'danger'}>
                      {f.validation_status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={f.verification_status === 'verified' ? 'success' : 'warning'}>
                      {f.verification_status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/admin/files/${f.file_id}`} className="text-teal hover:underline">
                      Details
                    </Link>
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
