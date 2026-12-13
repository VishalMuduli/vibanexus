 'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import type { KycProfileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

function AdminKycVerificationContent() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const focusUserId = searchParams.get('userId') || '';
  const [items, setItems] = useState<KycProfileRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | 'aadhaar' | 'pan'>('all');
  const [remarks, setRemarks] = useState('');
  const [cardRemarks, setCardRemarks] = useState<Record<string, string>>({});
  const [cardFieldErrors, setCardFieldErrors] = useState<Record<string, string>>({});
  const [submittingUid, setSubmittingUid] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [selectedDocs, setSelectedDocs] = useState<
    Record<
      string,
      Array<{
        doc_type: string;
        version_id?: string;
        is_current?: boolean;
        filename: string;
        size_bytes: number;
        content_type?: string;
        uploaded_at?: string;
      }>
    >
  >({});
  const [historyMap, setHistoryMap] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [duplicateAlerts, setDuplicateAlerts] = useState<Array<Record<string, unknown>>>([]);
  const [showAlerts, setShowAlerts] = useState(false);
  const [allCustomers, setAllCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [fullProfile, setFullProfile] = useState<Record<string, unknown> | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; contentType: string; filename: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      const list = await apiClient.adminKycAndSubs.listKyc(statusFilter || undefined, token);
      setItems(list);
      const docEntries = await Promise.all(
        list.slice(0, 25).map(async (item) => {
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
  }, [authLoading, statusFilter, user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (focusUserId) {
      setSearchQuery(focusUserId);
      setStatusFilter('');
    }
  }, [focusUserId]);

  const handleInspectDocs = async (userId: string) => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      const docs = await apiClient.adminKycAndSubs.getKycDocs(userId, token);
      setSelectedDocs((prev) => ({ ...prev, [userId]: docs }));
    } catch {
      // ignore
    }
  };

  const fetchEncryptedDocBlob = async (
    userId: string,
    docType: string,
    download = false,
    versionId?: string
  ) => {
    const token = (await user?.getIdToken()) || undefined;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const sp = new URLSearchParams();
    if (download) sp.set('download', 'true');
    if (versionId) sp.set('version_id', versionId);
    const qs = sp.toString();
    const resp = await fetch(
      `${env.apiBaseUrl}/admin/kyc/${encodeURIComponent(userId)}/documents/${encodeURIComponent(docType)}/file${qs ? `?${qs}` : ''}`,
      { headers }
    );
    if (!resp.ok) throw new Error('Unable to decrypt KYC document.');
    return resp.blob();
  };

  const handleViewEncryptedDoc = async (
    userId: string,
    docType: string,
    filename: string,
    versionId?: string
  ) => {
    setError(null);
    try {
      const blob = await fetchEncryptedDocBlob(userId, docType, false, versionId);
      const objUrl = URL.createObjectURL(blob);
      setPreviewDoc({
        title: `${docType.replace(/_/g, ' ').toUpperCase()} — ${filename}`,
        url: objUrl,
        contentType: blob.type,
        filename,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to view KYC document.');
    }
  };

  const handleDownloadEncryptedDoc = async (
    userId: string,
    docType: string,
    filename: string,
    versionId?: string
  ) => {
    setError(null);
    try {
      const blob = await fetchEncryptedDocBlob(userId, docType, true, versionId);
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || `${docType}.bin`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download KYC document.');
    }
  };

  const handleOpenFullProfile = async (userId: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const data = await apiClient.adminKycAndSubs.getCustomerFullProfile(userId, token);
      setFullProfile(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load customer profile.');
    }
  };

  const handleVerifyDocGroup = async (
    userId: string,
    docGroup: 'aadhaar' | 'pan',
    decision: 'approved' | 'rejected' | 'resubmission_required'
  ) => {
    const activeRemarks = (cardRemarks[userId] ?? remarks).trim();
    if ((decision === 'rejected' || decision === 'resubmission_required') && !activeRemarks) {
      setCardFieldErrors((prev) => ({
        ...prev,
        [userId]: 'Please enter a valid reason/remarks before rejecting or requesting resubmission.',
      }));
      return;
    }
    setCardFieldErrors((prev) => ({ ...prev, [userId]: '' }));
    setError(null);
    setActionSuccess(null);
    setSubmittingUid(userId);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.verifyDocGroup(
        userId,
        docGroup,
        {
          decision,
          remarks: activeRemarks || (decision === 'approved' ? `${docGroup.toUpperCase()} approved` : undefined),
        },
        token
      );
      setCardRemarks((prev) => ({ ...prev, [userId]: '' }));
      setActionSuccess(`${docGroup.toUpperCase()} updated to ${decision.replace(/_/g, ' ')}.`);
      window.dispatchEvent(new Event('viba:kyc-notifications-refresh'));
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process document verification.');
    } finally {
      setSubmittingUid(null);
    }
  };

  const handleDecision = async (userId: string, decision: 'approved' | 'rejected' | 'resubmission_required' | 'suspended') => {
    const activeRemarks = (cardRemarks[userId] ?? remarks).trim();
    if ((decision === 'rejected' || decision === 'resubmission_required' || decision === 'suspended') && !activeRemarks) {
      setCardFieldErrors((prev) => ({
        ...prev,
        [userId]: 'Please enter a valid reason/remarks before rejecting, requesting resubmission, or suspending.',
      }));
      return;
    }
    setCardFieldErrors((prev) => ({ ...prev, [userId]: '' }));
    setError(null);
    setActionSuccess(null);
    setSubmittingUid(userId);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.reviewKyc(
        userId,
        {
          decision,
          remarks: activeRemarks || (decision === 'approved' ? 'Approved by Admin' : undefined),
        },
        token
      );
      setCardRemarks((prev) => ({ ...prev, [userId]: '' }));
      setActionSuccess(`KYC status updated to ${decision.replace(/_/g, ' ')}.`);
      window.dispatchEvent(new Event('viba:kyc-notifications-refresh'));
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'KYC review failed.');
    } finally {
      setSubmittingUid(null);
    }
  };

  const handleReactivate = async (userId: string) => {
    const activeRemarks = (cardRemarks[userId] ?? remarks).trim();
    setError(null);
    setActionSuccess(null);
    setSubmittingUid(userId);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.reactivateCustomer(userId, activeRemarks || 'Account reactivated by Admin', token);
      setCardRemarks((prev) => ({ ...prev, [userId]: '' }));
      setActionSuccess('Customer account reactivated.');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Account reactivation failed.');
    } finally {
      setSubmittingUid(null);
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
        <h1 className="text-2xl font-bold text-navy">Admin Identity Verification Management</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Manual administrator review of customer Aadhaar &amp; PAN submissions, duplicate identity alerts, document inspection, and verification decisions.
        </p>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by customer name, email, or ID..."
          className="min-w-[200px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <select
          value={docTypeFilter}
          onChange={(e) => setDocTypeFilter(e.target.value as 'all' | 'aadhaar' | 'pan')}
          aria-label="Filter Document Type"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="all">All Document Types</option>
          <option value="aadhaar">Aadhaar Documents</option>
          <option value="pan">PAN Documents</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter KYC Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Requests</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="documents_submitted">Documents Submitted</option>
          <option value="manual_review_required">Manual Review Required</option>
          <option value="processing">Processing</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="resubmission_required">Resubmission Required</option>
          <option value="not_submitted">Not Submitted</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
          aria-label="Sort by Submission Date"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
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
      {actionSuccess && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{actionSuccess}</Card>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading KYC requests...</p>
      ) : error ? null : items.length === 0 ? (
        <EmptyState title="No KYC Requests Found" description="No user KYC profiles match the selected status." />
      ) : (
        <div className="space-y-3">
          {items
            .filter((k) => {
              const q = searchQuery.trim().toLowerCase();
              if (q) {
                const hay = `${k.full_name} ${k.email} ${k.user_id} ${k.mobile_number}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              if (docTypeFilter === 'aadhaar') {
                const docs = selectedDocs[k.user_id] || [];
                return Boolean(
                  k.aadhaar_front_uploaded ||
                  k.aadhaar_back_uploaded ||
                  k.e_aadhaar_uploaded ||
                  docs.some((d) => d.doc_type.includes('aadhaar'))
                );
              }
              if (docTypeFilter === 'pan') {
                const docs = selectedDocs[k.user_id] || [];
                return Boolean(
                  k.pan_card_uploaded ||
                  k.e_pan_uploaded ||
                  docs.some((d) => d.doc_type.includes('pan'))
                );
              }
              return true;
            })
            .sort((a, b) => {
              const da = new Date(a.submitted_at || a.updated_at || 0).getTime();
              const db = new Date(b.submitted_at || b.updated_at || 0).getTime();
              return sortOrder === 'newest' ? db - da : da - db;
            })
            .map((k) => (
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
                    Customer ID: <span className="font-mono text-navy">{k.user_id}</span> · Submitted:{' '}
                    {k.submitted_at ? new Date(k.submitted_at).toLocaleString() : '—'} · Updated:{' '}
                    {k.updated_at ? new Date(k.updated_at).toLocaleString() : '—'}
                  </p>
                  <p className="mt-1 text-ink-muted">
                    Email: {k.email} ({k.email_verified ? 'Verified' : 'Unverified'}) · Mobile: {k.mobile_number} ({k.mobile_verified ? 'OTP Verified' : 'Unverified'})
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-navy">
                    Masked Aadhaar: {k.aadhaar_masked} · Masked PAN: {k.pan_masked}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Docs: Aadhaar Front ({k.aadhaar_front_uploaded ? 'Yes' : 'No'}), Back ({k.aadhaar_back_uploaded ? 'Yes' : 'No'}), e-Aadhaar ({k.e_aadhaar_uploaded ? 'Yes' : 'No'}), PAN ({k.pan_card_uploaded ? 'Yes' : 'No'}), e-PAN ({k.e_pan_uploaded ? 'Yes' : 'No'}), Photo ({k.photo_uploaded ? 'Yes' : 'No'})
                  </p>

                  <div className="mt-3 grid gap-2 rounded-lg border border-surface-border bg-surface-muted p-3 text-[11px] sm:grid-cols-3">
                    <div>
                      <span className="text-ink-muted">Aadhaar Verification Status</span>
                      <p className="font-medium text-navy">{k.aadhaar_verification_result || 'pending'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">PAN Verification Status</span>
                      <p className="font-medium text-navy">{k.pan_verification_result || 'pending'}</p>
                    </div>
                    <div>
                      <span className="text-ink-muted">Duplicate Identity Check</span>
                      <p className={k.duplicate_alert ? 'font-bold text-red-600' : 'font-semibold text-emerald-700'}>
                        {k.duplicate_alert ? 'ALERT: Duplicate Detected' : 'Clear (Unique Identity)'}
                      </p>
                    </div>
                  </div>

                  {k.reviewed_at && (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Reviewed by <span className="font-mono text-navy">{k.reviewed_by}</span> on {k.reviewed_at.slice(0, 19).replace('T', ' ')}
                      {k.rejection_remarks ? ` · Remarks: ${k.rejection_remarks}` : ''}
                    </p>
                  )}
                </div>

                <div className="w-full space-y-2 border-t border-surface-border pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={cardRemarks[k.user_id] ?? ''}
                      onChange={(e) => {
                        setCardRemarks((prev) => ({ ...prev, [k.user_id]: e.target.value }));
                        if (cardFieldErrors[k.user_id]) {
                          setCardFieldErrors((prev) => ({ ...prev, [k.user_id]: '' }));
                        }
                      }}
                      placeholder="Enter reason/remarks (required for Reject, Resubmit, or Suspend)..."
                      className="min-w-[260px] flex-1 rounded-md border border-surface-border px-3 py-1.5 text-xs"
                    />
                  </div>
                  {cardFieldErrors[k.user_id] && (
                    <p className="text-[11px] font-medium text-red-600">{cardFieldErrors[k.user_id]}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => void handleInspectDocs(k.user_id)}>
                      Inspect Docs
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void handleOpenFullProfile(k.user_id)}>
                      Full Profile
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void handleViewHistory(k.user_id)}>
                      History
                    </Button>
                    <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleVerifyDocGroup(k.user_id, 'aadhaar', 'approved')}>
                      Approve Aadhaar
                    </Button>
                    <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleVerifyDocGroup(k.user_id, 'pan', 'approved')}>
                      Approve PAN
                    </Button>
                    <Button size="sm" disabled={submittingUid === k.user_id} onClick={() => void handleDecision(k.user_id, 'approved')}>
                      Approve Complete KYC
                    </Button>
                    <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleDecision(k.user_id, 'resubmission_required')}>
                      Request Resubmit
                    </Button>
                    <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleDecision(k.user_id, 'rejected')}>
                      Reject
                    </Button>
                    {k.status === 'suspended' ? (
                      <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleReactivate(k.user_id)}>
                        Reactivate
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled={submittingUid === k.user_id} onClick={() => void handleDecision(k.user_id, 'suspended')}>
                        Suspend
                      </Button>
                    )}
                  </div>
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
                      {selectedDocs[k.user_id]
                        .filter((d) => {
                          if (docTypeFilter === 'aadhaar') return d.doc_type.includes('aadhaar');
                          if (docTypeFilter === 'pan') return d.doc_type.includes('pan');
                          return true;
                        })
                        .map((d, idx) => (
                          <div
                            key={`${d.doc_type}-${d.version_id || idx}`}
                            className="flex flex-wrap items-center gap-1.5 rounded-md border border-surface-border bg-surface-muted/50 px-2.5 py-1.5"
                          >
                            <span className="font-medium text-navy">
                              {d.doc_type.replace(/_/g, ' ').toUpperCase()}
                            </span>
                            <span className="text-ink-muted">
                              ({d.filename} · {(d.size_bytes / 1024).toFixed(0)} KB
                              {d.uploaded_at ? ` · ${String(d.uploaded_at).slice(0, 16).replace('T', ' ')}` : ''})
                            </span>
                            {d.is_current === false && (
                              <StatusBadge variant="neutral">Previous Version</StatusBadge>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleViewEncryptedDoc(k.user_id, d.doc_type, d.filename, d.version_id)}
                            >
                              Preview
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void handleDownloadEncryptedDoc(k.user_id, d.doc_type, d.filename, d.version_id)}
                            >
                              Save
                            </Button>
                          </div>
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
            <div className="flex gap-2">
              <a
                href={previewDoc.url}
                download={previewDoc.filename}
                className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal"
              >
                Download File
              </a>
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

      {fullProfile && (
        <Card className="fixed inset-4 z-50 flex flex-col overflow-hidden border-navy bg-white p-5 text-xs shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2">
            <h2 className="text-sm font-bold text-navy">
              Complete Customer Profile — {String((fullProfile.user as Record<string, unknown>)?.full_name || fullProfile.user_id)}
            </h2>
            <Button size="sm" variant="outline" onClick={() => setFullProfile(null)}>
              Close
            </Button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            <div className="grid gap-3 rounded-lg border border-surface-border bg-surface-muted p-3 sm:grid-cols-3">
              <div>
                <span className="text-ink-muted">Customer ID</span>
                <p className="font-mono font-semibold text-navy">{String(fullProfile.user_id)}</p>
              </div>
              <div>
                <span className="text-ink-muted">Email</span>
                <p className="font-semibold text-navy">{String((fullProfile.user as Record<string, unknown>)?.email || '—')}</p>
              </div>
              <div>
                <span className="text-ink-muted">Account Status</span>
                <p className="font-semibold text-navy uppercase">{String((fullProfile.user as Record<string, unknown>)?.account_status || 'active')}</p>
              </div>
            </div>
            <div>
              <h3 className="font-semibold text-navy">Subscriptions ({Array.isArray(fullProfile.subscriptions) ? fullProfile.subscriptions.length : 0})</h3>
              <pre className="mt-1 max-h-40 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                {JSON.stringify(fullProfile.subscriptions || [], null, 2)}
              </pre>
            </div>
            <div>
              <h3 className="font-semibold text-navy">Payments ({Array.isArray(fullProfile.payments) ? fullProfile.payments.length : 0})</h3>
              <pre className="mt-1 max-h-40 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                {JSON.stringify(fullProfile.payments || [], null, 2)}
              </pre>
            </div>
            <div>
              <h3 className="font-semibold text-navy">Admin Activity History ({Array.isArray(fullProfile.activity_history) ? fullProfile.activity_history.length : 0})</h3>
              <pre className="mt-1 max-h-40 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                {JSON.stringify(fullProfile.activity_history || [], null, 2)}
              </pre>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

export default function AdminKycVerificationPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-ink-muted">Loading KYC verification module...</div>}>
      <AdminKycVerificationContent />
    </Suspense>
  );
}
