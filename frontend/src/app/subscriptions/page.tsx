'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { PlanCode, SubscriptionPlanConfig } from '@/types';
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

export default function SubscriptionsPage() {
  const { user, role } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const router = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'debit_card' | 'credit_card' | 'net_banking'>('upi');
  const [processingPlan, setProcessingPlan] = useState<PlanCode | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await apiClient.subscriptions.listPlans());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleActivateTrial = async () => {
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const sub = await apiClient.subscriptions.activateFreeTrial(token);
      setStatusMsg(`Free Trial activated! Valid until ${sub.expires_at.slice(0, 10)} (${sub.daily_download_limit} file/day).`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Free trial activation failed. Complete KYC verification first.');
    }
  };

  const handleCheckout = async (plan: SubscriptionPlanConfig) => {
    setError(null);
    setStatusMsg(null);

    if (plan.plan_code === 'free_trial') {
      await handleActivateTrial();
      return;
    }

    if (!user) {
      setError('Please sign in first to purchase a subscription.');
      return;
    }

    if (!window.Razorpay) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load Razorpay Checkout script.'));
        document.body.appendChild(script);
      }).catch(() => undefined);
    }

    if (!window.Razorpay) {
      setError('Razorpay Checkout script failed to load. Please refresh and try again.');
      return;
    }

    setProcessingPlan(plan.plan_code);
    try {
      const token = (await user?.getIdToken()) || undefined;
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
        setError('Razorpay Key ID is not configured. Set RAZORPAY_KEY_ID on the server or NEXT_PUBLIC_RAZORPAY_KEY_ID in .env.local.');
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
          name: user?.displayName || undefined,
          email: user?.email || undefined,
        },
        theme: {
          color: '#0095FF',
        },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
            setError('Payment checkout was cancelled.');
          },
        },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const freshToken = (await user?.getIdToken()) || token;
            const verified = await apiClient.razorpay.verifyPayment(
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                internal_order_id: order.internal_order_id,
              },
              freshToken
            );
            if (verified.subscription && verified.payment) {
              const qs = new URLSearchParams({
                plan: verified.subscription.plan_name,
                receipt: verified.payment.receipt_number || '',
                payment_id: verified.razorpay_payment_id,
                expires_at: verified.subscription.expires_at,
              });
              router.push(`/subscriptions/payment-success?${qs.toString()}`);
            } else {
              setStatusMsg(`Payment verified! Payment ID: ${verified.razorpay_payment_id}`);
            }
          } catch (verifyErr) {
            const msg = verifyErr instanceof ApiClientError ? verifyErr.message : 'Payment signature verification failed.';
            setError(msg);
            router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(msg)}&order_id=${encodeURIComponent(order.order_id)}`);
          } finally {
            setProcessingPlan(null);
          }
        },
      });

      rzp.on('payment.failed', (resp: RazorpayFailedResponse) => {
        setProcessingPlan(null);
        const desc = resp?.error?.description || resp?.error?.reason || 'Razorpay payment failed.';
        setError(desc);
        router.push(`/subscriptions/payment-failed?reason=${encodeURIComponent(desc)}&order_id=${encodeURIComponent(order.order_id)}`);
      });

      rzp.open();
    } catch (err) {
      setProcessingPlan(null);
      setError(err instanceof ApiClientError ? err.message : 'Order creation failed. Ensure your KYC is Admin-approved.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />

      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Subscription Plans' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1>ViBa Nexus Subscription Plans</h1>
          <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
            Admin-approved individual KYC verification is required before activating the 14-day Free Trial or any paid download subscription. Daily limits reset at 12:00 AM IST.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/kyc">
            <Button variant="outline" size="sm">Complete KYC Verification</Button>
          </Link>
          <Link href="/dashboard">
            <Button size="sm">My Subscription Dashboard</Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorMessage message={error} />
        </div>
      )}
      {statusMsg && (
        <Card className="mb-4 border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      {isAdmin && (
        <Card className="mb-4 border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
          <p className="font-semibold">
            Administrator Account — No subscription or daily download quota applies to Admin/Super Admin accounts. You have unlimited download access across the platform.
          </p>
        </Card>
      )}

      {/* Payment Method Selector */}
      <Card className="mb-6 p-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5 font-semibold text-navy">
            <CreditCard className="h-4 w-4 text-teal" /> Indian Payment Method:
          </span>
          {(['upi', 'debit_card', 'credit_card', 'net_banking'] as const).map((m) => (
            <label key={m} className="flex items-center gap-1.5 text-navy">
              <input
                type="radio"
                name="payMethod"
                checked={paymentMethod === m}
                onChange={() => setPaymentMethod(m)}
              />
              {m.replace(/_/g, ' ').toUpperCase()}
            </label>
          ))}
        </div>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading plans...</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => (
            <Card
              key={p.plan_code}
              className={`flex flex-col justify-between p-6 ${p.plan_code === 'standard' ? 'border-teal ring-1 ring-teal' : ''}`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-navy">{p.name}</h2>
                  {p.plan_code === 'standard' && <StatusBadge variant="teal">Popular</StatusBadge>}
                </div>
                <p className="mt-3 text-3xl font-bold text-navy">
                  ₹{p.price_inr.toLocaleString('en-IN')}
                  <span className="text-xs font-normal text-ink-muted"> / {p.validity_days} days</span>
                </p>
                <p className="mt-2 text-xs text-ink-muted">{p.description}</p>
                <ul className="mt-4 space-y-2 text-xs text-navy">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal" /> {p.daily_download_limit} file(s) / day
                  </li>
                  <li className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-teal" /> Resets 12:00 AM IST
                  </li>
                </ul>
              </div>
              <Button
                className="mt-6 w-full"
                variant={p.plan_code === 'free_trial' ? 'outline' : 'primary'}
                disabled={processingPlan === p.plan_code}
                onClick={() => void handleCheckout(p)}
              >
                {processingPlan === p.plan_code
                  ? 'Opening Razorpay...'
                  : p.plan_code === 'free_trial'
                    ? 'Activate Free Trial'
                    : `Pay with Razorpay (₹${p.price_inr})`}
              </Button>
            </Card>
          ))}
        </div>
      )}

      {/* Subscription Comparison Table */}
      <Card className="mt-8 overflow-x-auto p-6">
        <h2 className="mb-4 text-base font-bold text-navy">Subscription Plan Comparison</h2>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-surface-border text-ink-muted">
              <th className="py-2 pr-4 font-semibold">Feature</th>
              <th className="py-2 px-3 font-semibold text-navy">Free Trial</th>
              <th className="py-2 px-3 font-semibold text-navy">Basic</th>
              <th className="py-2 px-3 font-semibold text-navy">Standard</th>
              <th className="py-2 pl-3 font-semibold text-navy">Premium</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border text-navy">
            <tr>
              <td className="py-2.5 pr-4 font-medium">Price</td>
              <td className="py-2.5 px-3">Free</td>
              <td className="py-2.5 px-3">₹349</td>
              <td className="py-2.5 px-3">₹699</td>
              <td className="py-2.5 pl-3">₹2,499</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-medium">Validity</td>
              <td className="py-2.5 px-3">14 Days</td>
              <td className="py-2.5 px-3">45 Days</td>
              <td className="py-2.5 px-3">3 Months</td>
              <td className="py-2.5 pl-3">1 Year</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-medium">Downloads / Day</td>
              <td className="py-2.5 px-3">1</td>
              <td className="py-2.5 px-3">3</td>
              <td className="py-2.5 px-3">5</td>
              <td className="py-2.5 pl-3">10</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-medium">Identity Verification</td>
              <td className="py-2.5 px-3">Required</td>
              <td className="py-2.5 px-3">Required</td>
              <td className="py-2.5 px-3">Required</td>
              <td className="py-2.5 pl-3">Required</td>
            </tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}
