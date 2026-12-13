'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { KycProfileRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function KycPendingPage() {
  const [kyc, setKyc] = useState<KycProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setKyc(await apiClient.kyc.getMe());
    } catch {
      // unauthenticated or not submitted
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Identity Verification', href: '/kyc' },
            { label: 'Verification Status' },
          ]}
        />
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="rounded-lg bg-navy/5 p-3 text-navy">
            {kyc?.status === 'approved' ? (
              <ShieldCheck className="h-7 w-7 text-emerald-700" />
            ) : kyc?.status === 'rejected' || kyc?.status === 'suspended' ? (
              <AlertTriangle className="h-7 w-7 text-red-600" />
            ) : (
              <Clock className="h-7 w-7 text-amber-600" />
            )}
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-xl font-bold text-navy">Identity Verification Status</h1>
              {kyc && (
                <StatusBadge
                  variant={
                    kyc.status === 'approved'
                      ? 'success'
                      : kyc.status === 'rejected' || kyc.status === 'suspended'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {kyc.status.replace(/_/g, ' ').toUpperCase()}
                </StatusBadge>
              )}
            </div>

            {loading ? (
              <p className="mt-3 text-sm text-ink-muted">Checking verification status...</p>
            ) : !kyc ? (
              <div className="mt-3 space-y-4 text-sm text-ink-muted">
                <p>No identity verification application has been submitted for your account yet.</p>
                <Link href="/kyc">
                  <Button size="sm">Submit Identity Verification</Button>
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-4 text-sm">
                <p className="text-ink-muted">
                  {(kyc.status === 'pending_verification' ||
                    kyc.status === 'processing' ||
                    kyc.status === 'ai_verification_completed' ||
                    kyc.status === 'official_verification_pending' ||
                    kyc.status === 'manual_review_required') &&
                    'Your Aadhaar and PAN documents are encrypted and undergoing AI/ML authenticity & administrator verification. Free trial and paid downloads unlock automatically upon approval.'}
                  {kyc.status === 'approved' &&
                    'Your identity has been verified and approved. Download access is enabled for your active 14-day Free Trial or paid subscription.'}
                  {kyc.status === 'resubmission_required' &&
                    'Document resubmission is required. Please review the remarks below and re-upload clear, unedited documents.'}
                  {kyc.status === 'rejected' &&
                    'Your identity verification request was rejected. Review the remarks below.'}
                  {kyc.status === 'suspended' &&
                    'Your account has been suspended by an administrator. Downloads are disabled.'}
                </p>

                {kyc.ai_explanation && (
                  <div className="rounded-lg border border-surface-border bg-white p-3 text-xs text-ink-muted">
                    <span className="font-semibold text-navy">Verification Summary: </span>
                    {kyc.ai_explanation}
                  </div>
                )}

                <div className="grid gap-3 rounded-lg border border-surface-border bg-surface-muted p-4 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-ink-muted">Applicant Name</span>
                    <p className="font-semibold text-navy">{kyc.full_name}</p>
                  </div>
                  <div>
                    <span className="text-ink-muted">KYC Reference ID</span>
                    <p className="font-mono font-semibold text-navy">{kyc.kyc_id}</p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Masked Aadhaar</span>
                    <p className="font-mono font-semibold text-navy">{kyc.aadhaar_masked}</p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Masked PAN</span>
                    <p className="font-mono font-semibold text-navy">{kyc.pan_masked}</p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Submitted On</span>
                    <p className="font-mono text-navy">{kyc.submitted_at.slice(0, 19).replace('T', ' ')}</p>
                  </div>
                  <div>
                    <span className="text-ink-muted">Last Updated</span>
                    <p className="font-mono text-navy">{kyc.updated_at.slice(0, 19).replace('T', ' ')}</p>
                  </div>
                </div>

                {kyc.rejection_remarks && (
                  <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <strong>Administrator Remarks:</strong> {kyc.rejection_remarks}
                  </div>
                )}

                <div className="flex flex-wrap gap-3 pt-2">
                  <Link href="/dashboard">
                    <Button variant="outline" size="sm">Customer Dashboard</Button>
                  </Link>
                  {kyc.status === 'approved' ? (
                    <Link href="/subscriptions">
                      <Button size="sm">Activate Free Trial / Plans</Button>
                    </Link>
                  ) : (
                    <Link href="/kyc">
                      <Button size="sm">Update / View KYC Form</Button>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
