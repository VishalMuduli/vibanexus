'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { CheckCircle2, CreditCard, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { PlanCode, SubscriptionPlanConfig, UserDashboardSummary } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailedResponse {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (resp: RazorpayFailedResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export default function DashboardSubscriptionPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [dashboard, setDashboard] = useState<UserDashboardSummary | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'debit_card' | 'credit_card' | 'net_banking'>('upi');
  const [processingPlan, setProcessingPlan] = useState<PlanCode | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [planList, dash] = await Promise.all([
        apiClient.subscriptions.listPlans(),
        apiClient.subscriptions.getDashboard(token).catch(() => null),
      ]);
      setPlans(planList);
      setDashboard(dash);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const kycApproved = dashboard?.kyc_status === 'approved';
  const activeSub = dashboard?.subscription || null;

  const handleActivateTrial = async () => {
    setError(null);
    setStatusMsg(null);
    if (!kycApproved) {
      setError('Identity verification approval is required before activating the 14-day Free Trial or downloading resources.');
      return;
    }
    try {
      const token = (await user?.getIdToken()) || undefined;
      const sub = await apiClient.subscriptions.activateFreeTrial(token);
      setStatusMsg(`Free Trial activated! Valid until ${sub.expires_at.slice(0, 10)} (${sub.daily_download_limit} download/day).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to activate Free Trial.');
    }
  };

  const handlePurchaseNow = async (plan: SubscriptionPlanConfig) => {
    setError(null);
    setStatusMsg(null);

    if (!user) {
      router.push('/login');
      return;
    }

    if (plan.plan_code === 'free_trial') {
      await handleActivateTrial();
      return;
    }

    if (!kycApproved) {
      setError(
        'Identity verification approval is required before subscription activation or download access. Please upload your Aadhaar and PAN documents and wait for approval.'
      );
      return;
    }

    if (!window.Razorpay) {
      setError('Razorpay Checkout script is still loading. Please try again in a moment.');
      return;
    }

    setProcessingPlan(plan.plan_code);
    try {
      const token = (await user.getIdToken()) || undefined;
      const order = await apiClient.razorpay.createOrder(
        {
          amount: Math.round(plan.price_inr * 100),
          currency: 'INR',
          plan_code: plan.plan_code,
          payment_method: paymentMethod,
        },
        token
      );

      const razorpayKey = order.key_id || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
      if (!razorpayKey) {
        setProcessingPlan(null);
        setError('Razorpay Key ID is not configured on the server.');
        return;
      }

      const rzp = new window.Razorpay({
        key: razorpayKey,
        amount: order.amount,
        currency: order.currency,
        name: 'ViBa Nexus',
        description: `${plan.name} Subscription (${plan.validity_days} days)`,
        order_id: order.order_id,
        prefill: {
          name: user.displayName || undefined,
          email: user.email || undefined,
        },
        theme: { color: '#0095FF' },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
            setError('Payment checkout was cancelled before completion.');
          },
        },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const verified = await apiClient.razorpay.verifyPayment(
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                internal_order_id: order.internal_order_id,
              },
              token
            );
            if (verified.subscription && verified.payment) {
              await load();
              const qs = new URLSearchParams({
                plan: verified.subscription.plan_name,
                receipt: verified.payment.receipt_number || '',
                payment_id: verified.razorpay_payment_id,
                expires_at: verified.subscription.expires_at,
              });
              router.push(`/subscriptions/payment-success?${qs.toString()}`);
            } else {
              setError('Payment signature verification did not return an active subscription.');
            }
          } catch (err) {
            const reason = err instanceof ApiClientError ? err.message : 'Payment signature verification failed.';
            router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(reason)}`);
          } finally {
            setProcessingPlan(null);
          }
        },
      });

      rzp.on('payment.failed', (resp: RazorpayFailedResponse) => {
        setProcessingPlan(null);
        const reason = resp.error?.description || resp.error?.reason || 'Razorpay payment failed.';
        router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(reason)}`);
      });

      rzp.open();
    } catch (err) {
      setProcessingPlan(null);
      setError(err instanceof ApiClientError ? err.message : 'Unable to initiate Razorpay payment.');
    }
  };

  return (
    <div className="space-y-6">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'My Dashboard', href: '/dashboard' },
          { label: 'Purchase Subscription' },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Purchase Subscription</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Choose a ViBa Nexus GIS download plan. Daily limits reset at 12:00 AM IST.
          </p>
        </div>
        <Link href="/dashboard/identity-verification">
          <Button variant="outline" size="sm">Upload Identity Documents</Button>
        </Link>
      </div>

      {!kycApproved && (
        <Card className="border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">
                  Identity Verification Status: {(dashboard?.kyc_status || 'not_submitted').replace(/_/g, ' ').toUpperCase()}
                </p>
                <p className="mt-0.5">
                  Aadhaar &amp; PAN verification approval is required before subscription activation or download access. You can review all plans below and upload your documents at any time.
                </p>
              </div>
            </div>
            <Link href="/dashboard/identity-verification">
              <Button size="sm">Upload Aadhaar &amp; PAN</Button>
            </Link>
          </div>
        </Card>
      )}

      {activeSub && (
        <Card className="border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Active Plan: {activeSub.plan_name} ({activeSub.daily_download_limit} downloads/day)
            </span>
            <span className="font-mono">
              Start: {activeSub.started_at.slice(0, 10)} · Expires: {activeSub.expires_at.slice(0, 10)} (
              {Math.max(0, Math.ceil((new Date(activeSub.expires_at).getTime() - Date.now()) / 86400000))} days left)
            </span>
          </div>
        </Card>
      )}

      {error && <ErrorMessage message={error} />}
      {statusMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-navy">
          <CreditCard className="h-4 w-4 text-teal" /> Preferred Razorpay Payment Method:
        </span>
        {(['upi', 'debit_card', 'credit_card', 'net_banking'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setPaymentMethod(m)}
            className={`rounded-md border px-3 py-1.5 font-medium ${
              paymentMethod === m
                ? 'border-navy bg-navy text-white'
                : 'border-surface-border bg-white text-ink hover:border-teal'
            }`}
          >
            {m.replace('_', ' ').toUpperCase()}
          </button>
        ))}
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading subscription plans...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => {
            const isFree = p.plan_code === 'free_trial';
            const isCurrent = activeSub?.plan_code === p.plan_code;
            return (
              <Card key={p.plan_code} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-navy">{p.name}</h2>
                    {isCurrent ? (
                      <StatusBadge variant="success">Active</StatusBadge>
                    ) : isFree ? (
                      <StatusBadge variant="teal">14 Days</StatusBadge>
                    ) : (
                      <StatusBadge variant="navy">Razorpay</StatusBadge>
                    )}
                  </div>
                  <p className="mt-3 text-3xl font-bold text-navy">₹{p.price_inr}</p>
                  <p className="mt-1 text-xs font-medium text-teal">
                    {p.validity_days === 90
                      ? '3 Months'
                      : p.validity_days === 365
                        ? '1 Year'
                        : `${p.validity_days} Days`}{' '}
                    · {p.daily_download_limit} Download{p.daily_download_limit > 1 ? 's' : ''} Per Day
                  </p>
                  <p className="mt-3 text-xs text-ink-muted">{p.description}</p>
                </div>

                <div className="mt-5">
                  <Button
                    className="w-full"
                    variant={isFree ? 'outline' : 'primary'}
                    disabled={processingPlan === p.plan_code || (isFree && Boolean(dashboard?.free_trial_used))}
                    onClick={() => void handlePurchaseNow(p)}
                  >
                    {isFree
                      ? dashboard?.free_trial_used
                        ? 'Free Trial Already Claimed'
                        : 'Activate Free Trial'
                      : processingPlan === p.plan_code
                        ? 'Opening Razorpay...'
                        : 'Purchase Now'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Card className="p-4 text-xs text-ink-muted">
        <p className="flex items-center gap-2 font-medium text-navy">
          <CheckCircle2 className="h-4 w-4 text-teal" />
          Subscriptions are activated only after backend Razorpay signature &amp; webhook verification.
        </p>
      </Card>
    </div>
  );
}
