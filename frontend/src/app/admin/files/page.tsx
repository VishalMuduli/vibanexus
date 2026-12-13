'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Eye, Pencil, RefreshCw, RotateCcw, Trash2, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import type { ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminFilesPage() {
  const { user } = useAuth();
  const [files, setFiles] = useState<ResourceFileRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'size'>('newest');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<{ title: string; url: string; contentType: string; filename: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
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
  }, [formatFilter, statusFilter, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = files.filter((f) => {
      if (!q) return true;
      const hay = `${f.original_filename} ${f.file_id} ${f.resource_id || ''} ${f.uploaded_by || ''} ${f.detected_format}`.toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.original_filename.localeCompare(b.original_filename);
      if (sortBy === 'size') return b.file_size_bytes - a.file_size_bytes;
      const ta = new Date(a.uploaded_at || 0).getTime();
      const tb = new Date(b.uploaded_at || 0).getTime();
      return sortBy === 'oldest' ? ta - tb : tb - ta;
    });
  }, [files, searchQuery, sortBy]);

  const handleFetchBlob = async (fileId: string, filename: string, download: boolean) => {
    setError(null);
    setBusyId(fileId);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(
        `${env.apiBaseUrl}/admin/files/${encodeURIComponent(fileId)}/download${download ? '?download=true' : ''}`,
        { headers }
      );
      if (!resp.ok) throw new Error('Unable to retrieve stored file.');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
      } else {
        setPreviewFile({ title: filename, url: objUrl, contentType: blob.type, filename });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to access file.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRenameSubmit = async (fileId: string) => {
    const nextName = renameValue.trim();
    if (!nextName) return;
    setError(null);
    setNotice(null);
    setBusyId(fileId);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminFiles.update(fileId, { original_filename: nextName }, token);
      setRenamingId(null);
      setRenameValue('');
      setNotice(`Renamed file to "${nextName}".`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to rename file.');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveToggle = async (f: ResourceFileRecord) => {
    setError(null);
    setNotice(null);
    setBusyId(f.file_id);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (f.availability_status === 'archived') {
        await apiClient.adminFiles.restore(f.file_id, token);
        setNotice(`Restored "${f.original_filename}".`);
      } else {
        await apiClient.adminFiles.archive(f.file_id, token);
        setNotice(`Archived "${f.original_filename}".`);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update file status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (f: ResourceFileRecord) => {
    if (!window.confirm(`Delete file "${f.original_filename}"? This removes the file record.`)) return;
    setError(null);
    setNotice(null);
    setBusyId(f.file_id);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminFiles.delete(f.file_id, token);
      setNotice(`Deleted "${f.original_filename}".`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete file.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">File Upload &amp; Storage Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Manage uploaded GIS datasets, Shapefile ZIP packages, rasters, documents, checksums, and verification states.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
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
          placeholder="Search by filename, file ID, resource ID, or uploader..."
          className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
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
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name' | 'size')}
          aria-label="Sort files"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="name">Filename (A–Z)</option>
          <option value="size">Largest First</option>
        </select>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {notice && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</Card>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading files...</p>
      ) : filteredFiles.length === 0 ? (
        <EmptyState title="No Files Found" description="No stored files match the current search or filters." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Filename &amp; Storage</th>
                <th className="px-4 py-3">Resource &amp; Owner</th>
                <th className="px-4 py-3">Format &amp; Size</th>
                <th className="px-4 py-3">Uploaded</th>
                <th className="px-4 py-3">Validation / Verification</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filteredFiles.map((f) => (
                <tr key={f.file_id}>
                  <td className="px-4 py-3">
                    {renamingId === f.file_id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="rounded border border-surface-border px-2 py-1 text-xs"
                        />
                        <Button size="sm" disabled={busyId === f.file_id} onClick={() => void handleRenameSubmit(f.file_id)}>
                          Save
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRenamingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <p className="font-medium text-navy">{f.original_filename}</p>
                    )}
                    <p className="font-mono text-[10px] text-ink-muted">
                      {f.file_id} · {f.storage_provider}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-[11px] text-navy">{f.resource_id || 'Unlinked'}</p>
                    <p className="font-mono text-[10px] text-ink-muted">{f.uploaded_by || 'system'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge variant="navy">{f.detected_format}</StatusBadge>
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      {(f.file_size_bytes / 1024).toFixed(1)} KB
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">
                    {f.uploaded_at ? new Date(f.uploaded_at).toLocaleString() : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      <StatusBadge variant={f.validation_status === 'valid' ? 'success' : 'danger'}>
                        {f.validation_status}
                      </StatusBadge>
                      <StatusBadge variant={f.verification_status === 'verified' ? 'success' : 'warning'}>
                        {f.verification_status}
                      </StatusBadge>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === f.file_id}
                        onClick={() => void handleFetchBlob(f.file_id, f.original_filename, false)}
                      >
                        <Eye className="mr-1 h-3 w-3" /> Preview
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === f.file_id}
                        onClick={() => void handleFetchBlob(f.file_id, f.original_filename, true)}
                      >
                        <Download className="mr-1 h-3 w-3" /> Download
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRenamingId(f.file_id);
                          setRenameValue(f.original_filename);
                        }}
                      >
                        <Pencil className="mr-1 h-3 w-3" /> Rename
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === f.file_id}
                        onClick={() => void handleArchiveToggle(f)}
                      >
                        <RotateCcw className="mr-1 h-3 w-3" /> {f.availability_status === 'archived' ? 'Restore' : 'Archive'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === f.file_id}
                        onClick={() => void handleDelete(f)}
                      >
                        <Trash2 className="mr-1 h-3 w-3 text-red-600" /> Delete
                      </Button>
                      <Link href={`/admin/files/${f.file_id}`} className="inline-flex items-center px-1.5 text-xs font-medium text-teal hover:underline">
                        Details →
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {previewFile && (
        <Card className="fixed inset-4 z-50 flex flex-col overflow-hidden border-navy bg-white p-5 shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2">
            <h2 className="text-sm font-semibold text-navy">{previewFile.title}</h2>
            <div className="flex gap-2">
              <a
                href={previewFile.url}
                download={previewFile.filename}
                className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal"
              >
                Download File
              </a>
              <Button
                size="sm"
                onClick={() => {
                  URL.revokeObjectURL(previewFile.url);
                  setPreviewFile(null);
                }}
              >
                Close
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-auto rounded bg-surface-muted p-4 text-center">
            {previewFile.contentType.startsWith('image/') ? (
              <img src={previewFile.url} alt={previewFile.title} className="mx-auto max-h-[70vh] rounded border object-contain" />
            ) : (
              <iframe src={previewFile.url} title={previewFile.title} className="h-[72vh] w-full rounded border bg-white" />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
