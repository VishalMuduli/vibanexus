'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { FileValidationReport, ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminFileDetailPage() {
  const params = useParams<{ file_id: string }>();
  const fileId = params.file_id;

  const [file, setFile] = useState<ResourceFileRecord | null>(null);
  const [report, setReport] = useState<FileValidationReport | null>(null);
  const [versions, setVersions] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [f, rep, vers] = await Promise.all([
        apiClient.adminFiles.get(fileId),
        apiClient.adminFiles.getReport(fileId),
        apiClient.adminFiles.listVersions(fileId),
      ]);
      setFile(f);
      setReport(rep);
      setVersions(vers);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load file details.');
    }
  }, [fileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  };

  if (!file) {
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
            <h1 className="text-2xl font-bold text-navy">{file.original_filename}</h1>
            <StatusBadge variant={file.verification_status === 'verified' ? 'success' : 'warning'}>
              {file.verification_status}
            </StatusBadge>
          </div>
          <p className="mt-1 font-mono text-xs text-ink-muted">{file.file_id} · Resource: {file.resource_id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/files/${fileId}/edit`}>
            <Button variant="outline" size="sm">Edit Metadata</Button>
          </Link>
          {file.verification_status !== 'verified' && (
            <Button size="sm" onClick={() => void runAction(() => apiClient.adminFiles.verify(fileId, 'verified'))}>
              Verify File
            </Button>
          )}
          {file.availability_status !== 'archived' ? (
            <Button size="sm" variant="outline" onClick={() => void runAction(() => apiClient.adminFiles.archive(fileId))}>
              Archive
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => void runAction(() => apiClient.adminFiles.restore(fileId))}>
              Restore
            </Button>
          )}
          <Link href="/admin/files" className="self-center text-xs font-medium text-teal hover:underline">Back</Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Storage & Checksum Metadata</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">Detected Format</dt>
            <dd className="font-medium text-navy">{file.detected_format}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Storage Path</dt>
            <dd className="font-mono text-navy">{file.storage_path}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">SHA-256 Checksum</dt>
            <dd className="break-all font-mono text-navy">{file.checksum_sha256}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Malware Scan</dt>
            <dd className="text-navy">{file.malware_scan_status}</dd>
          </div>
        </dl>
      </Card>

      {report && (
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">Validation Report</h2>
          <pre className="mt-2 overflow-auto rounded bg-surface-muted p-3 font-mono text-[11px]">
            {JSON.stringify(report, null, 2)}
          </pre>
        </Card>
      )}

      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Version History ({versions.length})</h2>
        {versions.map((v) => (
          <div key={String(v.version_id)} className="mt-2 rounded border border-surface-border p-2.5">
            <strong>{String(v.version_number)}</strong> — {String(v.change_summary)}
          </div>
        ))}
      </Card>
    </div>
  );
}
