'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminFilesVerificationPage() {
  const [files, setFiles] = useState<ResourceFileRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setFiles(await apiClient.adminFiles.list({ status: 'verification_required' }));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load file verification queue.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (id: string, decision: 'verified' | 'rejected') => {
    setError(null);
    try {
      await apiClient.adminFiles.verify(id, decision);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">File Verification Queue</h1>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">Back to Files</Link>
      </div>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {error ? null : files.length === 0 ? (
        <EmptyState title="No Files Awaiting Verification" description="All uploaded files have been reviewed." />
      ) : (
        <div className="space-y-3">
          {files.map((f) => (
            <Card key={f.file_id} className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
              <div>
                <Link href={`/admin/files/${f.file_id}`} className="font-semibold text-navy hover:text-teal">
                  {f.original_filename}
                </Link>
                <p className="text-ink-muted">{f.detected_format} · Validation: {f.validation_status}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void handleAction(f.file_id, 'verified')}>Verify</Button>
                <Button size="sm" variant="outline" onClick={() => void handleAction(f.file_id, 'rejected')}>Reject</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
