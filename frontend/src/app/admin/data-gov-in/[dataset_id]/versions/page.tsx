'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DataGovInDatasetRecord, DataGovInVersionRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminDataGovInVersionsPage() {
  const params = useParams<{ dataset_id: string }>();
  const datasetId = params.dataset_id;

  const [dataset, setDataset] = useState<DataGovInDatasetRecord | null>(null);
  const [versions, setVersions] = useState<DataGovInVersionRecord[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [ds, vers] = await Promise.all([
        apiClient.adminDataGovIn.getDataset(datasetId),
        apiClient.adminDataGovIn.listVersions(datasetId),
      ]);
      setDataset(ds);
      setVersions(vers);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load dataset versions.');
    }
  }, [datasetId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUploadNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await apiClient.adminDataGovIn.uploadFile(datasetId, file);
      setFile(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  if (!dataset) {
    return (
      <div className="space-y-4">
        {error ? <ErrorMessage message={error} onRetry={load} /> : <p className="text-sm text-ink-muted">Loading...</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-navy">{dataset.title}</h1>
            <StatusBadge variant={dataset.resource_status === 'published' ? 'success' : 'teal'}>
              {dataset.resource_status}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-ink-muted">{dataset.publishing_department}</p>
        </div>
        <Link href="/admin/data-gov-in" className="text-xs font-medium text-teal hover:underline">
          Back to Data.gov.in Admin
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Upload Newer Official File Version</h2>
        <form onSubmit={handleUploadNewVersion} className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <input
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="flex-1 rounded-md border border-surface-border p-2"
          />
          <Button type="submit" size="sm" disabled={uploading || !file}>
            {uploading ? 'Uploading...' : 'Upload Version'}
          </Button>
        </form>
      </Card>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Version History ({versions.length})</h2>
        <div className="mt-3 space-y-2 text-xs">
          {versions.map((v) => (
            <div key={v.version_id} className="flex flex-wrap items-center justify-between rounded border border-surface-border p-3">
              <div>
                <span className="font-semibold text-navy">{v.version_label}</span>
                <span className="ml-2 text-ink-muted">{v.update_description}</span>
                {v.original_filename && (
                  <span className="ml-2 font-mono text-[11px] text-teal">
                    {v.original_filename} ({v.file_size})
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px] text-ink-muted">{v.upload_date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
