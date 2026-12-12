'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, type ResourceUpdateRecordItem } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminResourceUpdateDetailPage() {
  const params = useParams<{ update_id: string }>();
  const updateId = params?.update_id || '';
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [updateRec, setUpdateRec] = useState<ResourceUpdateRecordItem | null>(null);
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!updateId) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      setUpdateRec(await apiClient.resourceUpdates.get(updateId, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load update details.');
    } finally {
      setLoading(false);
    }
  }, [updateId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (kind: 'verify' | 'approve' | 'reject' | 'correction') => {
    setError(null);
    setMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      let res: ResourceUpdateRecordItem;
      if (kind === 'verify') {
        res = await apiClient.resourceUpdates.verify(updateId, token);
      } else if (kind === 'approve') {
        res = await apiClient.resourceUpdates.approve(updateId, { notes: notes || undefined, publish_immediately: true }, token);
      } else if (kind === 'reject') {
        res = await apiClient.resourceUpdates.reject(updateId, notes || 'Rejected during review.', token);
      } else {
        res = await apiClient.resourceUpdates.requestCorrection(updateId, notes || 'Correction requested.', token);
      }
      setUpdateRec(res);
      setMsg(`Action '${kind}' completed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="space-y-6">
      <Link href="/admin/resource-updates" className="inline-flex items-center gap-1.5 text-xs font-medium text-navy hover:text-teal">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Resource Updates
      </Link>

      {msg ? <div className="rounded-md border border-teal/30 bg-teal/5 px-4 py-2.5 text-xs font-medium text-navy">{msg}</div> : null}
      {error ? <ErrorMessage message={error} onRetry={load} /> : null}
      {loading ? <LoadingSkeleton count={2} /> : null}

      {!loading && updateRec ? (
        <div className="space-y-6">
          <Card className="p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-lg font-bold text-navy">
                Update {updateRec.update_id} · {updateRec.resource_title || updateRec.resource_id}
              </h1>
              <div className="flex gap-2">
                <StatusBadge variant="warning">{updateRec.verification_status}</StatusBadge>
                <StatusBadge variant="navy">{updateRec.approval_status}</StatusBadge>
              </div>
            </div>
            <p className="mt-2 text-ink-muted">{updateRec.update_description}</p>
            <p className="mt-1 text-ink-muted">
              Version: <strong>{updateRec.previous_version}</strong> &rarr; <strong>{updateRec.new_version}</strong> · Type:{' '}
              {updateRec.update_type} · Submitted by: {updateRec.submitted_by}
            </p>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5 text-xs">
              <h2 className="mb-3 text-sm font-semibold text-navy">Metadata Changes (Side-by-Side)</h2>
              {Object.keys(updateRec.metadata_changes).length === 0 ? (
                <p className="text-ink-muted">No metadata field changes recorded.</p>
              ) : (
                <table className="w-full text-left">
                  <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                    <tr>
                      <th className="px-2 py-1.5">Field</th>
                      <th className="px-2 py-1.5">Previous</th>
                      <th className="px-2 py-1.5">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-border">
                    {Object.entries(updateRec.metadata_changes).map(([field, diff]) => (
                      <tr key={field}>
                        <td className="px-2 py-1.5 font-medium text-navy">{field}</td>
                        <td className="px-2 py-1.5 text-ink-muted">{String(diff.previous ?? '—')}</td>
                        <td className="px-2 py-1.5 text-emerald-700">{String(diff.new ?? '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="p-5 text-xs">
              <h2 className="mb-3 text-sm font-semibold text-navy">File Change Detection</h2>
              {updateRec.file_changes.length === 0 ? (
                <p className="text-ink-muted">No file changes attached to this update.</p>
              ) : (
                <ul className="space-y-2">
                  {updateRec.file_changes.map((fc, i) => (
                    <li key={i} className="rounded border border-surface-border px-3 py-2">
                      <strong>{String(fc.filename || fc.file_id)}</strong> · {String(fc.change)} · {String(fc.format || '')}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card className="p-5 text-xs">
            <h2 className="mb-3 text-sm font-semibold text-navy">Verification &amp; Approval Actions</h2>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional review, rejection, or correction notes..."
              className="mb-3 w-full rounded border border-surface-border px-3 py-2"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void runAction('verify')} className="inline-flex items-center gap-1 rounded border border-surface-border px-3 py-1.5 font-medium text-navy hover:border-teal">
                <ShieldCheck className="h-3.5 w-3.5" /> Run Verification
              </button>
              <button type="button" onClick={() => void runAction('approve')} className="inline-flex items-center gap-1 rounded bg-navy px-3 py-1.5 font-medium text-white">
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Publish
              </button>
              <button type="button" onClick={() => void runAction('correction')} className="rounded border border-amber-300 bg-amber-50 px-3 py-1.5 font-medium text-amber-800">
                Request Correction
              </button>
              <button type="button" onClick={() => void runAction('reject')} className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700">
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
