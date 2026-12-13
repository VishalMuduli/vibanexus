'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, RefreshCw, LayoutDashboard } from 'lucide-react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

function PaymentFailedContent() {
  const params = useSearchParams();
  const reason = params.get('reason') || 'The payment could not be completed or verified.';
  const orderId = params.get('order_id') || '';

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Subscriptions', href: '/subscriptions' },
            { label: 'Payment Failed' },
          ]}
        />
      </div>

      <Card className="border-red-200 p-6 sm:p-8">
        <div className="flex items-center gap-3 text-red-600">
          <AlertCircle className="h-8 w-8" />
          <div>
            <h1 className="text-xl font-bold text-navy">Payment Failed or Cancelled</h1>
            <p className="text-xs text-ink-muted">Your subscription was not activated.</p>
          </div>
        </div>

        <div className="mt-5 space-y-2 rounded-lg border border-red-100 bg-red-50/60 p-4 text-xs text-red-900">
          <p><strong>Reason:</strong> {reason}</p>
          {orderId && <p className="font-mono">Order ID: {orderId}</p>}
          <p className="text-red-800">
            No subscription has been activated. If any amount was debited, Razorpay automatically reconciles or refunds it.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/subscriptions">
            <Button size="sm">
              <RefreshCw className="mr-1.5 h-4 w-4" /> Retry Payment
            </Button>
          </Link>
          <Link href="/dashboard">
            <Button variant="outline" size="sm">
              <LayoutDashboard className="mr-1.5 h-4 w-4" /> Customer Dashboard
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function PaymentFailedPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-10 text-sm text-ink-muted">Loading...</div>}>
      <PaymentFailedContent />
    </Suspense>
  );
}
