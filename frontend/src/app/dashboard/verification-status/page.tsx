'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { KycProfileRecord, KycStatus } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

function formatStatusLabel(status: KycStatus | undefined): string {
  switch (status) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'resubmission_required':
      return 'Resubmission Required';
    case 'suspended':
      return 'Suspended';
    case 'processing':
      return 'Processing';
    case 'manual_review_required':
    case 'pending_verification':
    case 'ai_verification_completed':
    case 'official_verification_pending':
      return 'Pending Review';
    default:
      return 'Not Submitted';
  }
}

function statusVariant(status: KycStatus | undefined): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'approved') return 'success';
  if (status === 'rejected' || status === 'suspended') return 'danger';
  if (!status || status === 'not_submitted') return 'neutral';
  return 'warning';
}

export default function VerificationStatusPage() {
  const { user } = useAuth();
  const [kyc, setKyc] = useState<KycProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      setKyc(await apiClient.kyc.getMe(token));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load verification status.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const displayLabel = formatStatusLabel(kyc?.status);

  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'My Dashboard', href: '/dashboard' },
          { label: 'Identity Verification Status' },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Identity Verification Status</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Track your Aadhaar, PAN, AI/ML document authenticity, and Administrator review progress.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh Status
          </Button>
          <Link href="/dashboard/identity-verification">
            <Button size="sm">Upload / Update Documents</Button>
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading verification status...</p>
      ) : !kyc ? (
        <Card className="p-6 text-xs">
          <div className="flex items-start gap-3">
            <Clock className="h-6 w-6 text-amber-600" />
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-navy">Status: Not Submitted</h2>
                <StatusBadge variant="neutral">Not Submitted</StatusBadge>
              </div>
              <p className="text-ink-muted">
                You have not submitted your Aadhaar and PAN documents yet. Upload your identity documents to unlock your 14-day Free Trial and resource downloads.
              </p>
              <Link href="/dashboard/identity-verification">
                <Button size="sm">Upload Identity Documents</Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="p-6 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                {kyc.status === 'approved' ? (
                  <ShieldCheck className="h-7 w-7 text-emerald-700" />
                ) : kyc.status === 'rejected' || kyc.status === 'suspended' ? (
                  <AlertTriangle className="h-7 w-7 text-red-600" />
                ) : (
                  <Clock className="h-7 w-7 text-amber-600" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-navy">{kyc.full_name}</h2>
                    <StatusBadge variant={statusVariant(kyc.status)}>{displayLabel}</StatusBadge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-ink-muted">
                    KYC ID: {kyc.kyc_id} · Masked Aadhaar: {kyc.aadhaar_masked} · Masked PAN: {kyc.pan_masked}
                  </p>
                </div>
              </div>
              <div className="text-right text-[11px] text-ink-muted">
                <p>Submitted: <span className="font-mono text-navy">{kyc.submitted_at.slice(0, 19).replace('T', ' ')}</span></p>
                <p>Last Updated: <span className="font-mono text-navy">{kyc.updated_at.slice(0, 19).replace('T', ' ')}</span></p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">Aadhaar Verification Status</p>
                <p className="mt-1 font-semibold text-navy">
                  {kyc.aadhaar_verification_result || (kyc.aadhaar_front_uploaded || kyc.e_aadhaar_uploaded ? 'Uploaded' : 'Not Uploaded')}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Official: {kyc.aadhaar_official_status || 'not_checked'}
                </p>
              </div>

              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">PAN Verification Status</p>
                <p className="mt-1 font-semibold text-navy">
                  {kyc.pan_verification_result || (kyc.pan_card_uploaded || kyc.e_pan_uploaded ? 'Uploaded' : 'Not Uploaded')}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Official: {kyc.pan_official_status || 'not_checked'}
                </p>
              </div>

              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">AI/ML Verification Status</p>
                <p className="mt-1 font-semibold text-navy">
                  Authenticity: {kyc.authenticity_status || 'pending'} · OCR: {kyc.ocr_status || 'pending'}
                </p>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  Risk Level: {(kyc.risk_level || 'low').toUpperCase()} ({typeof kyc.risk_score === 'number' ? `${kyc.risk_score}/100` : 'N/A'})
                </p>
              </div>

              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">Official Verification Status</p>
                <p className="mt-1 font-semibold text-navy">
                  Aadhaar: {kyc.aadhaar_official_status || 'pending'} · PAN: {kyc.pan_official_status || 'pending'}
                </p>
              </div>

              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">Admin Review Status</p>
                <p className="mt-1 font-semibold text-navy">
                  {kyc.reviewed_at ? `Reviewed (${displayLabel})` : 'Awaiting Administrator Review'}
                </p>
                {kyc.reviewed_at && (
                  <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                    On {kyc.reviewed_at.slice(0, 19).replace('T', ' ')}
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-surface-border bg-surface-muted p-3">
                <p className="text-ink-muted">Submission Date</p>
                <p className="mt-1 font-mono font-semibold text-navy">
                  {kyc.submitted_at.slice(0, 10)}
                </p>
              </div>
            </div>

            {kyc.ai_explanation && (
              <div className="mt-4 rounded-lg border border-surface-border bg-white p-3">
                <span className="font-semibold text-navy">AI/ML Verification Summary: </span>
                <span className="text-ink-muted">{kyc.ai_explanation}</span>
              </div>
            )}

            {kyc.rejection_remarks && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <span className="font-semibold">Reviewer / Rejection Remarks: </span>
                {kyc.rejection_remarks}
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              {(kyc.status === 'resubmission_required' || kyc.status === 'rejected' || kyc.status === 'processing' || kyc.status === 'manual_review_required') && (
                <Link href="/dashboard/identity-verification">
                  <Button variant="outline" size="sm">Resubmit / Update Documents</Button>
                </Link>
              )}
              {kyc.status === 'approved' && (
                <Link href="/dashboard/subscription">
                  <Button size="sm">View / Upgrade Subscription</Button>
                </Link>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
