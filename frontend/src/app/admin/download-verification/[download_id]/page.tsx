'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  apiClient,
  type DownloadLogRecord,
  type DownloadRequestRecord,
  type FileAvailabilityCheckRecord,
} from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminDownloadDetailPage() {
  const params = useParams<{ download_id: string }>();
  const downloadId = params?.download_id || '';
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestRec, setRequestRec] = useState<DownloadRequestRecord | null>(null);
  const [logs, setLogs] = useState<DownloadLogRecord[]>([]);
  const [fileCheck, setFileCheck] = useState<FileAvailabilityCheckRecord | null>(null);
  const [notes, setNotes] = useState('');
  const [disableDownloads, setDisableDownloads] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!downloadId) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const res = await apiClient.downloadVerification.getRequestDetail(downloadId, token);
      setRequestRec(res.request);
      setLogs(res.logs);
      setFileCheck(res.file_check);
      setNotes(res.request.notes || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load download request detail.');
    } finally {
      setLoading(false);
    }
  }, [downloadId, user]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = await apiClient.downloadVerification.reviewRequest(
        downloadId,
        { notes, disable_resource_downloads: disableDownloads },
        token
      );
      setRequestRec(updated);
      setMsg('Administrator review saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save review.');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryFileCheck = async () => {
    if (!requestRec?.file_id) return;
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const chk = await apiClient.downloadVerification.retryFile(requestRec.file_id, token);
      setFileCheck(chk);
      setMsg(`Storage check completed: ${chk.availability_status} (Checksum: ${chk.checksum_status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/admin/download-verification/requests"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-navy hover:text-teal"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Download Requests
        </Link>
      </div>

      {msg ? (
        <div className="rounded-md border border-teal/30 bg-teal/5 px-4 py-2.5 text-xs font-medium text-navy">
          {msg}
        </div>
      ) : null}

      {error ? <ErrorMessage message={error} onRetry={loadDetail} /> : null}
      {loading ? <LoadingSkeleton count={2} /> : null}

      {!loading && requestRec ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h1 className="text-lg font-bold text-navy">Download Request {requestRec.download_id}</h1>
            <dl className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">Status</dt>
                <dd><StatusBadge variant="navy">{requestRec.status}</StatusBadge></dd>
              </div>
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">Resource</dt>
                <dd className="font-medium text-navy">
                  <Link href={`/admin/resources/${requestRec.resource_id}`} className="hover:underline">
                    {requestRec.resource_title || requestRec.resource_id}
                  </Link>
                </dd>
              </div>
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">File</dt>
                <dd>{requestRec.file_name || 'External / Resource'}</dd>
              </div>
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">Method</dt>
                <dd>{requestRec.download_method || '—'}</dd>
              </div>
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">Access Category</dt>
                <dd>{requestRec.access_type}</dd>
              </div>
              <div className="flex justify-between border-b border-surface-border pb-1.5">
                <dt className="text-ink-muted">Requested At</dt>
                <dd>{new Date(requestRec.requested_at).toLocaleString()}</dd>
              </div>
              {requestRec.failure_reason ? (
                <div className="rounded-md bg-rose-50 p-2.5 text-rose-700">
                  <strong>Reason:</strong> {requestRec.failure_reason}
                </div>
              ) : null}
            </dl>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-navy">File Availability & Integrity Check</h2>
              {requestRec.file_id ? (
                <button
                  type="button"
                  onClick={handleRetryFileCheck}
                  className="inline-flex items-center gap-1 rounded border border-surface-border px-2.5 py-1 text-xs font-medium text-navy hover:border-teal"
                >
                  <RefreshCw className="h-3 w-3" /> Retry Verification
                </button>
              ) : null}
            </div>
            {fileCheck ? (
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between border-b border-surface-border pb-1.5">
                  <dt className="text-ink-muted">Storage Object Exists</dt>
                  <dd className="font-semibold">{fileCheck.storage_object_exists ? 'Yes' : 'No'}</dd>
                </div>
                <div className="flex justify-between border-b border-surface-border pb-1.5">
                  <dt className="text-ink-muted">Availability</dt>
                  <dd><StatusBadge variant="teal">{fileCheck.availability_status}</StatusBadge></dd>
                </div>
                <div className="flex justify-between border-b border-surface-border pb-1.5">
                  <dt className="text-ink-muted">SHA-256 Status</dt>
                  <dd>{fileCheck.checksum_status}</dd>
                </div>
                <div className="flex justify-between pb-1.5">
                  <dt className="text-ink-muted">Checked At</dt>
                  <dd>{new Date(fileCheck.checked_at).toLocaleString()}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-ink-muted">No file availability check recorded for this request.</p>
            )}

            <form onSubmit={handleReview} className="mt-5 space-y-3 border-t border-surface-border pt-4">
              <label className="block text-xs font-medium text-navy">Administrator Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs text-rose-700">
                <input
                  type="checkbox"
                  checked={disableDownloads}
                  onChange={(e) => setDisableDownloads(e.target.checked)}
                />
                <ShieldAlert className="h-3.5 w-3.5" /> Disable unsafe download configuration for this resource
              </label>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
              >
                {saving ? 'Saving...' : 'Save Review'}
              </button>
            </form>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-navy">Download Event History</h2>
            {logs.length === 0 ? (
              <p className="text-xs text-ink-muted">No events logged.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {logs.map((l) => (
                  <li key={l.log_id} className="flex flex-wrap justify-between rounded border border-surface-border px-3 py-2">
                    <span>
                      <strong>{l.event_type}</strong> — {l.outcome} {l.failure_reason ? `(${l.failure_reason})` : ''}
                    </span>
                    <span className="text-ink-muted">{new Date(l.event_timestamp).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
