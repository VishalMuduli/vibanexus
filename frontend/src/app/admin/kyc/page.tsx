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
  const [statusFilter, setStatusFilter] = useState('');
  const [remarks, setRemarks] = useState('');
  const [selectedDocs, setSelectedDocs] = useState<
    Record<string, Array<{ doc_type: string; filename: string; size_bytes: number; content_type?: string; uploaded_at?: string }>>
  >({});
  const [historyMap, setHistoryMap] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [duplicateAlerts, setDuplicateAlerts] = useState<Array<Record<string, unknown>>>([]);
  const [showAlerts, setShowAlerts] = useState(false);
  const [allCustomers, setAllCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; contentType: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const list = await apiClient.adminKycAndSubs.listKyc(statusFilter || undefined, token);
      setItems(list);
      const docEntries = await Promise.all(
        list.map(async (item) => {
          try {
            const docs = await apiClient.adminKycAndSubs.getKycDocs(item.user_id, token);
            return [item.user_id, docs] as const;
          } catch {
            return [item.user_id, []] as const;
          }
        })
      );
      setSelectedDocs(Object.fromEntries(docEntries));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load KYC requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, user]);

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

  const handleVerifyDocGroup = async (
    userId: string,
    docGroup: 'aadhaar' | 'pan',
    decision: 'approved' | 'rejected' | 'resubmission_required'
  ) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.verifyDocGroup(
        userId,
        docGroup,
        {
          decision,
          remarks: remarks.trim() || `${docGroup.toUpperCase()} ${decision.replace(/_/g, ' ')}`,
        },
        token
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process document verification.');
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

  const handleReEvaluate = async (userId: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.reEvaluateKyc(userId, token);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'AI re-evaluation failed.');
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

  const handleToggleAllCustomers = async () => {
    const next = !showAllCustomers;
    setShowAllCustomers(next);
    if (next) {
      try {
        const token = (await user?.getIdToken()) || undefined;
        const customers = await apiClient.adminKycAndSubs.listCustomers(undefined, token);
        setAllCustomers(customers);
        const docEntries = await Promise.all(
          customers.map(async (c) => {
            const uid = String(c.user_id || '');
            if (!uid) return [uid, []] as const;
            try {
              const docs = await apiClient.adminKycAndSubs.getKycDocs(uid, token);
              return [uid, docs] as const;
            } catch {
              return [uid, []] as const;
            }
          })
        );
        setSelectedDocs((prev) => ({ ...prev, ...Object.fromEntries(docEntries) }));
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load customer database records.');
      }
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Admin AI Verification &amp; KYC Monitoring</h1>
        <p className="mt-1 text-xs text-ink-muted">
          AI/ML-assisted Aadhaar &amp; PAN authenticity analysis, fraud risk scoring, duplicate identity detection, and manual review decisions.
        </p>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter KYC Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="manual_review_required">Manual Review Required</option>
          <option value="processing">Processing</option>
          <option value="ai_verification_completed">AI Verification Completed</option>
          <option value="official_verification_pending">Official Verification Pending</option>
          <option value="pending_verification">Pending Verification (Legacy)</option>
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
        <Button size="sm" variant="outline" onClick={() => void handleToggleAllCustomers()}>
          {showAllCustomers ? 'Hide All Customers' : 'All Database Customers'}
        </Button>
      </Card>

      {showAllCustomers && (
        <Card className="overflow-x-auto p-4 text-xs">
          <h2 className="mb-3 text-sm font-semibold text-navy">
            All Registered Customers in Database ({allCustomers.length})
          </h2>
          {allCustomers.length === 0 ? (
            <p className="text-ink-muted">No customer records found in database.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                <tr>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Contact</th>
                  <th className="px-3 py-2">Aadhaar / PAN</th>
                  <th className="px-3 py-2">Uploaded Documents</th>
                  <th className="px-3 py-2">KYC Status</th>
                  <th className="px-3 py-2">Subscription &amp; Quota</th>
                  <th className="px-3 py-2">Account</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {allCustomers.map((c) => (
                  <tr key={String(c.user_id)}>
                    <td className="px-3 py-2">
                      <p className="font-semibold text-navy">{String(c.full_name || '—')}</p>
                      <p className="font-mono text-[10px] text-ink-muted">{String(c.user_id)}</p>
                    </td>
                    <td className="px-3 py-2">
                      <p>{String(c.email || '—')}</p>
                      <p className="text-ink-muted">{String(c.mobile_number || '—')}</p>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      <p>{String(c.masked_aadhaar || '—')}</p>
                      <p>{String(c.masked_pan || '—')}</p>
                    </td>
                    <td className="px-3 py-2">
                      {(selectedDocs[String(c.user_id)] || []).length === 0 ? (
                        <span className="text-[11px] text-ink-muted">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {(selectedDocs[String(c.user_id)] || []).map((d) => (
                            <button
                              key={d.doc_type}
                              type="button"
                              onClick={() => void handleViewEncryptedDoc(String(c.user_id), d.doc_type, d.filename)}
                              className="rounded border border-surface-border bg-white px-2 py-0.5 text-[11px] font-medium text-navy hover:border-teal"
                            >
                              {d.doc_type.replace(/_/g, ' ')}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge variant={c.kyc_status === 'approved' ? 'success' : c.kyc_status === 'rejected' || c.kyc_status === 'suspended' ? 'danger' : 'warning'}>
                        {String(c.kyc_status || 'not_submitted')}
                      </StatusBadge>
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-medium text-navy">{String(c.plan_name || 'None')}</p>
                      <p className="text-[11px] text-ink-muted">
                        Used: {String(c.downloads_used_today ?? 0)} / {String(c.daily_download_limit ?? 0)}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge variant={c.account_status === 'active' ? 'teal' : 'danger'}>
                        {String(c.account_status || 'active')}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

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
                    Docs: Aadhaar Front ({k.aadhaar_front_uploaded ? 'Yes' : 'No'}), Back ({k.aadhaar_back_uploaded ? 'Yes' : 'No'}), e-Aadhaar ({k.e_aadhaar_uploaded ? 'Yes' : 'No'}), PAN ({k.pan_card_uploaded ? 'Yes' : 'No'}), e-PAN ({k.e_pan_uploaded ? 'Yes' : 'No'}), Photo ({k.photo_uploaded ? 'Yes' : 'No'})
                  </p>

                  {/* AI/ML Verification & Fraud Monitoring Panel */}
                  <div className="mt-3 grid gap-2 rounded-lg border border-surface-border bg-surface-muted p-3 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <span className="text-ink-muted">Risk Score &amp; Level</span>
                      <p className="font-semibold text-navy">
                        {typeof k.risk_score === 'number' ? `${k.risk_score}/100` : 'N/A'} ({(k.risk_level || 'low').toUpperCase()})
                      </p>
                    </div>
                    <div>
                      <span className="text-ink-muted">OCR Extraction Status</span>
                      <p className="font-semibold text-navy">{k.ocr_status || 'pending'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Document Authenticity</span>
                      <p className="font-semibold text-navy">{k.authenticity_status || 'pending'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Aadhaar Verification Result</span>
                      <p className="font-medium text-navy">{k.aadhaar_verification_result || 'not_evaluated'}</p>
                      <p className="text-[10px] text-ink-muted">Official: {k.aadhaar_official_status || 'not_checked'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">PAN Verification Result</span>
                      <p className="font-medium text-navy">{k.pan_verification_result || 'not_evaluated'}</p>
                      <p className="text-[10px] text-ink-muted">Official: {k.pan_official_status || 'not_checked'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Duplicate Identity Alert</span>
                      <p className={k.duplicate_alert ? 'font-bold text-red-600' : 'font-semibold text-emerald-700'}>
                        {k.duplicate_alert ? 'ALERT: Duplicate Detected' : 'Clear (Unique Identity)'}
                      </p>
                    </div>
                  </div>

                  {k.cross_document_match && (
                    <p className="mt-2 text-[11px] text-navy">
                      <span className="font-semibold">Cross-Document Match:</span> Name={k.cross_document_match.name_match_level} ({k.cross_document_match.name_similarity}), DOB={k.cross_document_match.dob_match}, Classification={k.cross_document_match.classification_consistent ? 'Consistent' : 'Incomplete/Mismatch'}
                    </p>
                  )}

                  {k.risk_indicators && k.risk_indicators.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {k.risk_indicators.map((ind) => (
                        <span key={ind} className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] text-amber-900">
                          {ind}
                        </span>
                      ))}
                    </div>
                  )}

                  {k.ai_explanation && (
                    <p className="mt-2 rounded border border-slate-200 bg-white p-2 text-[11px] text-slate-700">
                      <span className="font-semibold text-navy">AI Explanation: </span>
                      {k.ai_explanation}
                    </p>
                  )}

                  {k.reviewed_at && (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Reviewed by <span className="font-mono text-navy">{k.reviewed_by}</span> on {k.reviewed_at.slice(0, 19).replace('T', ' ')}
                      {k.rejection_remarks ? ` · Remarks: ${k.rejection_remarks}` : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => void handleReEvaluate(k.user_id)}>
                    Re-run AI Check
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleInspectDocs(k.user_id)}>
                    Inspect Docs
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleViewHistory(k.user_id)}>
                    History
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleVerifyDocGroup(k.user_id, 'aadhaar', 'approved')}>
                    Approve Aadhaar
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void handleVerifyDocGroup(k.user_id, 'pan', 'approved')}>
                    Approve PAN
                  </Button>
                  <Button size="sm" onClick={() => void handleDecision(k.user_id, 'approved')}>
                    Approve Complete KYC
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
                          View {d.doc_type.replace(/_/g, ' ')} ({d.filename} · {(d.size_bytes / 1024).toFixed(0)} KB{d.uploaded_at ? ` · ${String(d.uploaded_at).slice(0, 10)}` : ''})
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
