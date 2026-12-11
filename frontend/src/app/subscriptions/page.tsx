'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { PlanCode, SubscriptionPlanConfig } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function SubscriptionsPage() {
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>('basic');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'debit_card' | 'credit_card' | 'net_banking'>('upi');
  const [orderInfo, setOrderInfo] = useState<{ order_id: string; amount_inr: number; plan_code: string } | null>(null);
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
      const sub = await apiClient.subscriptions.activateFreeTrial();
      setStatusMsg(`Free Trial activated! Valid until ${sub.expires_at.slice(0, 10)} (${sub.daily_download_limit} file/day).`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Free trial activation failed. Complete KYC verification first.');
    }
  };

  const handleCreateOrder = async (planCode: PlanCode) => {
    setError(null);
    setStatusMsg(null);
    setSelectedPlan(planCode);
    if (planCode === 'free_trial') {
      await handleActivateTrial();
      return;
    }
    try {
      const order = await apiClient.subscriptions.createOrder({
        plan_code: planCode,
        payment_method: paymentMethod,
      });
      setOrderInfo(order);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Order creation failed. Ensure your KYC is Admin-approved.');
    }
  };

  const handleConfirmPayment = async (outcome: 'paid' | 'failed') => {
    if (!orderInfo) return;
    setError(null);
    try {
      const res = await apiClient.subscriptions.verifyPayment({
        order_id: orderInfo.order_id,
        transaction_id: `TXN_${Date.now()}`,
        payment_status: outcome,
      });
      setOrderInfo(null);
      setStatusMsg(
        `Payment confirmed! Receipt ${res.payment.receipt_number}. ${res.subscription.plan_name} active until ${res.subscription.expires_at.slice(0, 10)}.`
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Payment verification failed.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
                onClick={() => void handleCreateOrder(p.plan_code)}
              >
                {p.plan_code === 'free_trial' ? 'Activate Free Trial' : `Subscribe (₹${p.price_inr})`}
              </Button>
            </Card>
          ))}
        </div>
      )}

      {orderInfo && (
        <Card className="mt-6 border-navy/20 bg-surface-muted p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">
            Complete Payment — Order {orderInfo.order_id} ({selectedPlan.toUpperCase()})
          </h2>
          <p className="mt-1 text-ink-muted">
            Total Payable: <strong>₹{orderInfo.amount_inr}</strong> via <strong>{paymentMethod.replace(/_/g, ' ').toUpperCase()}</strong>
          </p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => void handleConfirmPayment('paid')}>
              Verify & Complete Payment
            </Button>
            <Button size="sm" variant="outline" onClick={() => void handleConfirmPayment('failed')}>
              Cancel / Simulate Failed Payment
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
