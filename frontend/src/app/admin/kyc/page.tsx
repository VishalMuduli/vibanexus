'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { KycProfileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminKycVerificationPage() {
  const [items, setItems] = useState<KycProfileRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('pending_verification');
  const [remarks, setRemarks] = useState('');
  const [selectedDocs, setSelectedDocs] = useState<Record<string, Array<{ doc_type: string; filename: string; size_bytes: number }>>>({});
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
      const docs = await apiClient.adminKycAndSubs.getKycDocs(userId);
      setSelectedDocs((prev) => ({ ...prev, [userId]: docs }));
    } catch {
      // ignore
    }
  };

  const handleDecision = async (userId: string, decision: 'approved' | 'rejected' | 'resubmission_required') => {
    setError(null);
    try {
      await apiClient.adminKycAndSubs.reviewKyc(userId, {
        decision,
        remarks: remarks.trim() || decision.replace(/_/g, ' '),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'KYC review failed.');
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
          <option value="">All Requests</option>
        </select>
        <input
          type="text"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Admin verification / rejection remarks..."
          className="flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
      </Card>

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
                    Email: {k.email} · Mobile: {k.mobile_number} ({k.mobile_verified ? 'OTP Verified' : 'Unverified'})
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-navy">
                    Masked Aadhaar: {k.aadhaar_masked} · Masked PAN: {k.pan_masked}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Docs: Aadhaar Front ({k.aadhaar_front_uploaded ? 'Yes' : 'No'}), Back ({k.aadhaar_back_uploaded ? 'Yes' : 'No'}), PAN ({k.pan_card_uploaded ? 'Yes' : 'No'})
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => void handleInspectDocs(k.user_id)}>
                    Inspect Docs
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
                </div>
              </div>

              {selectedDocs[k.user_id] && (
                <div className="mt-3 border-t border-surface-border pt-2.5 text-[11px] text-ink-muted">
                  Private KYC Documents: {selectedDocs[k.user_id].map((d) => `${d.doc_type}: ${d.filename} (${d.size_bytes} B)`).join(' | ') || 'None uploaded'}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
