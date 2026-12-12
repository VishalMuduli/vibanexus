'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, FileCheck2, Loader2, Lock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, type PublicDownloadableFileItem } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface Props {
  resourceId: string;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'Verified size pending';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResourceDownloadSection({ resourceId }: Props) {
  const { user } = useAuth();
  const [files, setFiles] = useState<PublicDownloadableFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await apiClient.downloadVerification.listPublicFiles(resourceId);
      setFiles(list);
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleDownload = async (item: PublicDownloadableFileItem, key: string) => {
    setActiveKey(key);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const auth = await apiClient.downloadVerification.requestDownload(
        {
          resource_id: item.resource_id,
          file_id: item.file_id || undefined,
        },
        token
      );
      setStatusMsg(auth.message);
      window.open(auth.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download authorization failed.');
    } finally {
      setActiveKey(null);
    }
  };

  if (loading) {
    return (
      <Card className="p-5">
        <p className="text-xs text-ink-muted">Checking verified file availability...</p>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2">
        <FileCheck2 className="h-4 w-4 text-teal" />
        <h2 className="text-sm font-semibold text-navy">Verified Resource Files & Download</h2>
      </div>

      {errorMsg ? (
        <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : null}

      {statusMsg ? (
        <div className="mt-3 rounded-md border border-teal/30 bg-teal/5 px-3 py-2 text-xs text-navy">
          {statusMsg}
        </div>
      ) : null}

      {files.length === 0 ? (
        <p className="mt-3 text-xs text-ink-muted">
          No verified downloadable files are currently attached to this resource.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {files.map((item, idx) => {
            const key = item.file_id || `ext-${idx}`;
            const isBusy = activeKey === key;
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-surface-border bg-surface-muted/40 p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-navy">{item.file_name}</span>
                    <StatusBadge variant="navy">{item.file_format}</StatusBadge>
                    <StatusBadge variant={item.downloadable ? 'success' : 'warning'}>
                      {item.availability_status.replace('_', ' ')}
                    </StatusBadge>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Size: {formatBytes(item.file_size_bytes)} · Version: {item.file_version} · Source:{' '}
                    {item.source_name || 'Verified Official Source'} · Access: {item.access_category}
                  </p>
                  {item.licence || item.last_verified_at ? (
                    <p className="text-[11px] text-ink-muted">
                      {item.licence ? `Licence: ${item.licence}` : ''}
                      {item.last_verified_at
                        ? ` · Verified: ${new Date(item.last_verified_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  ) : null}
                  {!item.downloadable && item.unavailable_reason ? (
                    <p className="text-[11px] text-amber-700">{item.unavailable_reason}</p>
                  ) : null}
                </div>

                {item.downloadable ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDownload(item, key)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light disabled:opacity-60"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : item.is_external_link ? (
                      <ExternalLink className="h-3.5 w-3.5" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {isBusy ? 'Verifying...' : item.is_external_link ? 'Open Verified Source' : 'Download'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                    <Lock className="h-3.5 w-3.5" /> Unavailable
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
