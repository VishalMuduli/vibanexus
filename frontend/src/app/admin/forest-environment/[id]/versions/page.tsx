'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Globe, ShieldCheck, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ForestEnvDatasetRecord, ForestEnvVersionRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminForestEnvironmentVersionsPage() {
  const params = useParams<{ id: string }>();
  const resourceId = params?.id;

  const [dataset, setDataset] = useState<ForestEnvDatasetRecord | null>(null);
  const [versions, setVersions] = useState<ForestEnvVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    if (!resourceId) return;
    setLoading(true);
    setError(null);
    try {
      const [ds, vers] = await Promise.all([
        apiClient.adminForestEnvironment.getDataset(resourceId),
        apiClient.adminForestEnvironment.listVersions(resourceId),
      ]);
      setDataset(ds);
      setVersions(vers);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load forest & environment dataset.');
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: () => Promise<ForestEnvDatasetRecord>) => {
    setError(null);
    try {
      const updated = await fn();
      setDataset(updated);
      if (resourceId) {
        setVersions(await apiClient.adminForestEnvironment.listVersions(resourceId));
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !resourceId) return;
    setUploading(true);
    setError(null);
    try {
      const updated = await apiClient.adminForestEnvironment.uploadFile(resourceId, file);
      setDataset(updated);
      setVersions(await apiClient.adminForestEnvironment.listVersions(resourceId));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  if (loading) {
    return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;
  }

  if (error && !dataset) {
    return <ErrorMessage message={error} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/forest-environment" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Forest &amp; Environment
        </Link>
        {dataset && (
          <Link href={`/forest-environment/${dataset.resource_id}`} className="text-xs font-medium text-navy hover:underline">
            View Public Page →
          </Link>
        )}
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {dataset && (
        <Card className="p-6">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant="navy">{dataset.file_format}</StatusBadge>
            <StatusBadge variant={dataset.verification_status === 'verified' ? 'success' : 'warning'}>
              {dataset.verification_status}
            </StatusBadge>
            <StatusBadge variant={dataset.resource_status === 'published' ? 'teal' : 'neutral'}>
              {dataset.resource_status}
            </StatusBadge>
          </div>

          <h1 className="mt-3 text-xl font-bold text-navy">{dataset.title}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {dataset.environment_category_label} · {[dataset.state, dataset.forest_division].filter(Boolean).join(' / ') || 'India'}
          </p>
          <p className="mt-3 text-sm text-ink-muted">{dataset.description}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-surface-border pt-4">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Upload New Version'}
              <input type="file" className="hidden" disabled={uploading} onChange={handleFileUpload} />
            </label>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void runAction(() => apiClient.adminForestEnvironment.validateDataset(dataset.resource_id))}
            >
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Validate
            </Button>
            {dataset.verification_status !== 'verified' && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void runAction(() => apiClient.adminForestEnvironment.verifyDataset(dataset.resource_id))}
              >
                <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Verify
              </Button>
            )}
            {dataset.resource_status !== 'published' && (
              <Button
                size="sm"
                onClick={() => void runAction(() => apiClient.adminForestEnvironment.publishDataset(dataset.resource_id))}
              >
                <Globe className="mr-1 h-3.5 w-3.5" /> Publish
              </Button>
            )}
            {dataset.resource_status !== 'archived' && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void runAction(() => apiClient.adminForestEnvironment.archiveDataset(dataset.resource_id))}
              >
                Archive
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card className="overflow-x-auto">
        <div className="border-b border-surface-border px-4 py-3">
          <h2 className="text-sm font-semibold text-navy">Version History ({versions.length})</h2>
        </div>
        {versions.length === 0 ? (
          <p className="p-4 text-xs text-ink-muted">No versions uploaded yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Version</th>
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Uploaded By</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {versions.map((v) => (
                <tr key={v.version_id}>
                  <td className="px-4 py-3 font-medium text-navy">{v.version_label}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{v.original_filename || '—'}</td>
                  <td className="px-4 py-3">{v.file_size || '—'}</td>
                  <td className="px-4 py-3 text-ink-muted">{v.uploaded_by}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-muted">{v.upload_date}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={v.verification_status === 'verified' ? 'success' : 'neutral'}>
                      {v.verification_status}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
