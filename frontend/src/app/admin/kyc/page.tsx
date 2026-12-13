'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import type { KycProfileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminKycVerificationPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<KycProfileRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('pending_verification');
  const [remarks, setRemarks] = useState('');
  const [selectedDocs, setSelectedDocs] = useState<Record<string, Array<{ doc_type: string; filename: string; size_bytes: number; content_type?: string }>>>({});
  const [historyMap, setHistoryMap] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [duplicateAlerts, setDuplicateAlerts] = useState<Array<Record<string, unknown>>>([]);
  const [showAlerts, setShowAlerts] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; contentType: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await apiClient.adminKycAndSubs.listKyc(statusFilter || undefined));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load KYC requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleInspectDocs = async (userId: string) => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      const docs = await apiClient.adminKycAndSubs.getKycDocs(userId, token);
      setSelectedDocs((prev) => ({ ...prev, [userId]: docs }));
    } catch {
      // ignore
    }
  };

  const handleViewEncryptedDoc = async (userId: string, docType: string, filename: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(
        `${env.apiBaseUrl}/admin/kyc/${encodeURIComponent(userId)}/documents/${encodeURIComponent(docType)}/file`,
        { headers }
      );
      if (!resp.ok) throw new Error('Unable to decrypt KYC document.');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      setPreviewDoc({ title: `${docType.replace(/_/g, ' ').toUpperCase()} — ${filename}`, url: objUrl, contentType: blob.type });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to view KYC document.');
    }
  };

  const handleDecision = async (userId: string, decision: 'approved' | 'rejected' | 'resubmission_required' | 'suspended') => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.reviewKyc(
        userId,
        {
          decision,
          remarks: remarks.trim() || decision.replace(/_/g, ' '),
        },
        token
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'KYC review failed.');
    }
  };

  const handleReactivate = async (userId: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.reactivateCustomer(userId, remarks.trim() || 'Account reactivated by Admin', token);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Account reactivation failed.');
    }
  };

  const handleViewHistory = async (userId: string) => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      const rows = await apiClient.adminKycAndSubs.getKycHistory(userId, token);
      setHistoryMap((prev) => ({ ...prev, [userId]: rows }));
    } catch {
      // ignore
    }
  };

  const handleToggleAlerts = async () => {
    const next = !showAlerts;
    setShowAlerts(next);
    if (next) {
      try {
        const token = (await user?.getIdToken()) || undefined;
        setDuplicateAlerts(await apiClient.adminKycAndSubs.listDuplicateAlerts(token));
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Admin KYC Verification Dashboard</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Verify individual Aadhaar/PAN identity submissions and approve eligibility for Free Trial and Paid Subscriptions.
        </p>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter KYC Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="pending_verification">Pending Verification</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="resubmission_required">Resubmission Required</option>
          <option value="suspended">Suspended</option>
          <option value="">All Requests</option>
        </select>
        <input
          type="text"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Admin verification / rejection remarks..."
          className="flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <Button size="sm" variant="outline" onClick={() => void handleToggleAlerts()}>
          {showAlerts ? 'Hide Duplicate Alerts' : 'Duplicate Identity Alerts'}
        </Button>
      </Card>

      {showAlerts && (
        <Card className="border-amber-200 bg-amber-50/50 p-4 text-xs">
          <h2 className="mb-2 text-sm font-semibold text-navy">Duplicate Account Detection Alerts ({duplicateAlerts.length})</h2>
          {duplicateAlerts.length === 0 ? (
            <p className="text-ink-muted">No duplicate identity attempts detected.</p>
          ) : (
            <div className="space-y-1.5">
              {duplicateAlerts.map((a) => (
                <div key={String(a.alert_id)} className="rounded border border-amber-200 bg-white p-2">
                  <p className="font-medium text-navy">
                    Attempted User: <span className="font-mono">{String(a.attempted_user_id)}</span> matched{' '}
                    <span className="font-mono">{String(a.matched_user_id)}</span>
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Matched on: {Array.isArray(a.match_reasons) ? a.match_reasons.join(', ') : ''} · {String(a.masked_aadhaar || '')} · {String(a.masked_pan || '')} · {String(a.detected_at).slice(0, 19).replace('T', ' ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading KYC requests...</p>
      ) : items.length === 0 ? (
        <EmptyState title="No KYC Requests Found" description="No user KYC profiles match the selected status." />
      ) : (
        <div className="space-y-3">
          {items.map((k) => (
            <Card key={k.kyc_id} className="p-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-navy">{k.full_name}</span>
                    <StatusBadge
                      variant={
                        k.status === 'approved' ? 'success' : k.status === 'rejected' ? 'danger' : 'warning'
                      }
                    >
                      {k.status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1 text-ink-muted">
                    Email: {k.email} ({k.email_verified ? 'Verified' : 'Unverified'}) · Mobile: {k.mobile_number} ({k.mobile_verified ? 'OTP Verified' : 'Unverified'})
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-navy">
                    Masked Aadhaar: {k.aadhaar_masked} · Masked PAN: {k.pan_masked}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Docs: Aadhaar Front ({k.aadhaar_front_uploaded ? 'Yes' : 'No'}), Back ({k.aadhaar_back_uploaded ? 'Yes' : 'No'}), PAN ({k.pan_card_uploaded ? 'Yes' : 'No'}), Photo ({k.photo_uploaded ? 'Yes' : 'No'})
                  </p>
                  {k.reviewed_at && (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Reviewed by <span className="font-mono text-navy">{k.reviewed_by}</span> on {k.reviewed_at.slice(0, 19).replace('T', ' ')}
                      {k.rejection_remarks ? ` · Remarks: ${k.rejection_remarks}` : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => void handleInspectDocs(k.user_id)}>
                    Inspect Docs
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleViewHistory(k.user_id)}>
                    History
                  </Button>
                  <Button size="sm" onClick={() => void handleDecision(k.user_id, 'approved')}>
                    Approve
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleDecision(k.user_id, 'resubmission_required')}>
                    Request Resubmit
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleDecision(k.user_id, 'rejected')}>
                    Reject
                  </Button>
                  {k.status === 'suspended' ? (
                    <Button size="sm" variant="outline" onClick={() => void handleReactivate(k.user_id)}>
                      Reactivate
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => void handleDecision(k.user_id, 'suspended')}>
                      Suspend
                    </Button>
                  )}
                </div>
              </div>

              {historyMap[k.user_id] && (
                <div className="mt-3 border-t border-surface-border pt-2.5 text-[11px] text-ink-muted">
                  <p className="mb-1.5 font-medium text-navy">Verification Audit History:</p>
                  {historyMap[k.user_id].length === 0 ? (
                    <p>No verification actions logged yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {historyMap[k.user_id].map((h) => (
                        <p key={String(h.log_id)} className="font-mono">
                          {String(h.timestamp).slice(0, 19).replace('T', ' ')} · {String(h.previous_status)} → {String(h.new_status)} by {String(h.admin_uid)} {h.remarks ? `(${String(h.remarks)})` : ''}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selectedDocs[k.user_id] && (
                <div className="mt-3 border-t border-surface-border pt-2.5 text-[11px] text-ink-muted">
                  <p className="mb-2 font-medium text-navy">Private Encrypted KYC Documents (Admin-only):</p>
                  {selectedDocs[k.user_id].length === 0 ? (
                    <p>No documents uploaded yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedDocs[k.user_id].map((d) => (
                        <Button
                          key={d.doc_type}
                          size="sm"
                          variant="outline"
                          onClick={() => void handleViewEncryptedDoc(k.user_id, d.doc_type, d.filename)}
                        >
                          View {d.doc_type.replace(/_/g, ' ')} ({d.filename})
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {previewDoc && (
        <Card className="fixed inset-4 z-50 flex flex-col overflow-hidden border-navy bg-white p-5 shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2">
            <h2 className="text-sm font-semibold text-navy">{previewDoc.title}</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                URL.revokeObjectURL(previewDoc.url);
                setPreviewDoc(null);
              }}
            >
              Close Viewer
            </Button>
          </div>
          <div className="flex-1 overflow-auto bg-surface-muted p-4 text-center">
            {previewDoc.contentType.includes('pdf') ? (
              <iframe src={previewDoc.url} title={previewDoc.title} className="h-full min-h-[420px] w-full rounded border" />
            ) : (
              <img src={previewDoc.url} alt={previewDoc.title} className="mx-auto max-h-[70vh] rounded border object-contain" />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
