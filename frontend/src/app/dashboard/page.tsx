'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Download, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { UserDashboardSummary } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function UserSubscriptionDashboardPage() {
  const [data, setData] = useState<UserDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.subscriptions.getDashboard());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Sign in to view your subscription and quota dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'My Subscription Dashboard' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>Customer Subscription & Quota Dashboard</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Track your KYC verification, active subscription validity, daily IST download allowance, and receipts.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/kyc">
            <Button variant="outline" size="sm">KYC Status</Button>
          </Link>
          <Link href="/subscriptions">
            <Button size="sm">Upgrade / Renew Plan</Button>
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading dashboard...</p>
      ) : (
        data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <p className="text-xs text-ink-muted">KYC Verification</p>
                <div className="mt-2">
                  <StatusBadge variant={data.kyc_status === 'approved' ? 'success' : 'warning'}>
                    <ShieldCheck className="mr-1 h-3 w-3" /> {data.kyc_status.replace(/_/g, ' ').toUpperCase()}
                  </StatusBadge>
                </div>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-ink-muted">Current Plan</p>
                <p className="mt-1 text-xl font-bold text-navy">
                  {data.subscription ? data.subscription.plan_name : 'No Active Plan'}
                </p>
                {data.subscription && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Expires: {data.subscription.expires_at.slice(0, 10)}
                  </p>
                )}
              </Card>

              <Card className="p-4">
                <p className="text-xs text-ink-muted">Downloads Used Today ({data.ist_date})</p>
                <p className="mt-1 text-2xl font-bold text-navy">
                  {data.downloads_used_today} / {data.daily_limit}
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs text-ink-muted">Remaining Today</p>
                <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-teal">
                  <Download className="h-5 w-5" /> {data.remaining_today}
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">Resets 12:00 AM IST</p>
              </Card>
            </div>

            {data.subscription && data.remaining_today === 0 && (
              <Card className="border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                Daily download limit reached ({data.daily_limit} file(s)/day). Your quota will reset automatically at 12:00 AM IST.
              </Card>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5 text-xs">
                <h2 className="text-sm font-semibold text-navy">Payment History ({data.payments.length})</h2>
                {data.payments.length === 0 ? (
                  <p className="mt-2 text-ink-muted">No subscription payments recorded.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.payments.map((p) => (
                      <div key={p.transaction_id} className="flex items-center justify-between rounded border border-surface-border p-2.5">
                        <div>
                          <p className="font-medium text-navy">
                            {p.plan_code.toUpperCase()} — ₹{p.amount_inr}
                          </p>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {p.receipt_number || p.transaction_id} · {p.payment_method.toUpperCase()}
                          </p>
                        </div>
                        <StatusBadge variant={p.payment_status === 'paid' ? 'success' : 'danger'}>
                          {p.payment_status}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Bell className="h-4 w-4 text-teal" /> Account Notifications
                </h2>
                {data.notifications.length === 0 ? (
                  <p className="mt-2 text-ink-muted">No notifications.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.notifications.map((n) => (
                      <div key={n.notification_id} className="rounded border border-surface-border p-2.5">
                        <p className="text-navy">{n.message}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-ink-muted">{n.created_at}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )
      )}
    </div>
  );
}
