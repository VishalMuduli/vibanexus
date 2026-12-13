'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Compass, LayoutDashboard } from 'lucide-react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

function PaymentSuccessContent() {
  const params = useSearchParams();
  const planName = params.get('plan') || 'Subscription Plan';
  const receipt = params.get('receipt') || '';
  const paymentId = params.get('payment_id') || '';
  const expiresAt = params.get('expires_at') || '';

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Subscriptions', href: '/subscriptions' },
            { label: 'Payment Success' },
          ]}
        />
      </div>

      <Card className="border-emerald-200 p-6 sm:p-8">
        <div className="flex items-center gap-3 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
          <div>
            <h1 className="text-xl font-bold text-navy">Payment Confirmed &amp; Subscription Active</h1>
            <p className="text-xs text-ink-muted">Your Razorpay payment signature has been verified on the server.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-3 rounded-lg border border-surface-border bg-surface-muted p-4 text-xs sm:grid-cols-2">
          <div>
            <span className="text-ink-muted">Activated Plan</span>
            <p className="font-semibold text-navy">{planName}</p>
          </div>
          {receipt && (
            <div>
              <span className="text-ink-muted">Receipt Number</span>
              <p className="font-mono font-semibold text-navy">{receipt}</p>
            </div>
          )}
          {paymentId && (
            <div>
              <span className="text-ink-muted">Razorpay Payment ID</span>
              <p className="font-mono text-navy">{paymentId}</p>
            </div>
          )}
          {expiresAt && (
            <div>
              <span className="text-ink-muted">Valid Until</span>
              <p className="font-mono text-navy">{expiresAt.slice(0, 10)}</p>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/dashboard">
            <Button size="sm">
              <LayoutDashboard className="mr-1.5 h-4 w-4" /> Go to Customer Dashboard
            </Button>
          </Link>
          <Link href="/explore">
            <Button variant="outline" size="sm">
              <Compass className="mr-1.5 h-4 w-4" /> Browse GIS Resources
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-10 text-sm text-ink-muted">Loading payment details...</div>}>
      <PaymentSuccessContent />
    </Suspense>
  );
}
