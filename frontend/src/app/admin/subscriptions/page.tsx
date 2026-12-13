'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, History } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import type { PlanCode, SubscriptionPlanConfig } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminSubscriptionsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<'subscriptions' | 'customers' | 'payments'>('subscriptions');
  const [subFilter, setSubFilter] = useState<'all' | 'active' | 'free_trial' | 'paid' | 'expired' | 'suspended' | 'cancelled'>('all');
  const [subs, setSubs] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [userDownloads, setUserDownloads] = useState<{ userId: string; rows: Array<Record<string, unknown>> } | null>(null);
  const [selectedSub, setSelectedSub] = useState<Record<string, unknown> | null>(null);
  const [q, setQ] = useState('');
  const [adjustPlan, setAdjustPlan] = useState<PlanCode>('basic');
  const [adjustReason, setAdjustReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      const term = q.trim() || undefined;
      const [subRows, custRows, payRows, planList] = await Promise.all([
        apiClient.adminKycAndSubs.listSubscriptions(term, token),
        apiClient.adminKycAndSubs.listCustomers(term, token),
        apiClient.adminKycAndSubs.listPayments(term, token),
        apiClient.subscriptions.listPlans(),
      ]);
      setSubs(subRows);
      setCustomers(custRows);
      setPayments(payRows);
      setPlans(planList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, q, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePlanSave = async (plan: SubscriptionPlanConfig) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.updatePlan(plan.plan_code, plan, token);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Super Admin required to update plan pricing.');
    }
  };

  const handleManageUser = async (
    userId: string,
    action: 'activate' | 'extend' | 'change_plan' | 'suspend' | 'reactivate' | 'cancel',
    planCode?: PlanCode,
    extendDays?: number
  ) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminKycAndSubs.manageUserSubscription(
        userId,
        {
          action,
          plan_code: planCode || adjustPlan,
          extend_days: extendDays,
          reason: adjustReason.trim() || `Admin ${action.replace(/_/g, ' ')} via Subscription Management`,
        },
        token
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Subscription action failed.');
    }
  };

  const handleViewDownloads = async (userId: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const rows = await apiClient.adminKycAndSubs.getUserDownloads(userId, token);
      setUserDownloads({ userId, rows });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load user download history.');
    }
  };

  const handleExportExcel = async () => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`${env.apiBaseUrl}/admin/subscriptions/export-excel`, { headers });
      if (!resp.ok) throw new Error('Excel export failed.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vibanexus_subscriptions_report.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Admin Subscription Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Monitor registered customers, KYC status, active/expired subscriptions, payments, IST daily usage, and Excel reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleExportExcel()}>
            <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Export Excel (.xlsx)
          </Button>
          <a
            href={`${env.apiBaseUrl}/admin/subscriptions/export`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border px-3 py-2 text-xs font-medium text-navy hover:border-teal"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {/* Plan Configuration */}
      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Plan Pricing & Daily Download Limits (Super Admin)</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {plans.map((p, idx) => (
            <div key={p.plan_code} className="space-y-2 rounded border border-surface-border p-3">
              <p className="font-semibold text-navy">{p.name}</p>
              <label className="block">
                <span className="text-ink-muted">Price (₹)</span>
                <input
                  type="number"
                  value={p.price_inr}
                  onChange={(e) => {
                    const next = [...plans];
                    next[idx] = { ...p, price_inr: Number(e.target.value) };
                    setPlans(next);
                  }}
                  className="mt-0.5 w-full rounded border border-surface-border px-2 py-1"
                />
              </label>
              <label className="block">
                <span className="text-ink-muted">Validity (Days)</span>
                <input
                  type="number"
                  value={p.validity_days}
                  onChange={(e) => {
                    const next = [...plans];
                    next[idx] = { ...p, validity_days: Number(e.target.value) };
                    setPlans(next);
                  }}
                  className="mt-0.5 w-full rounded border border-surface-border px-2 py-1"
                />
              </label>
              <label className="block">
                <span className="text-ink-muted">Daily Limit</span>
                <input
                  type="number"
                  value={p.daily_download_limit}
                  onChange={(e) => {
                    const next = [...plans];
                    next[idx] = { ...p, daily_download_limit: Number(e.target.value) };
                    setPlans(next);
                  }}
                  className="mt-0.5 w-full rounded border border-surface-border px-2 py-1"
                />
              </label>
              <Button size="sm" variant="outline" className="w-full" onClick={() => void handlePlanSave(p)}>
                Save Plan
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {/* Search & Customer Subscriptions Table */}
      <Card className="p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
          className="flex gap-2 text-xs"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search customer by name, email, or mobile..."
            className="flex-1 rounded-md border border-surface-border px-3 py-1.5"
          />
          <select
            value={subFilter}
            onChange={(e) => setSubFilter(e.target.value as typeof subFilter)}
            aria-label="Filter Subscriptions"
            className="rounded-md border border-surface-border bg-white px-2.5 py-1.5"
          >
            <option value="all">All Subscriptions</option>
            <option value="active">Active</option>
            <option value="free_trial">Free Trial</option>
            <option value="paid">Paid Plans</option>
            <option value="expired">Expired</option>
            <option value="suspended">Suspended</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={adjustPlan}
            onChange={(e) => setAdjustPlan(e.target.value as PlanCode)}
            aria-label="Target plan for admin adjustment"
            className="rounded-md border border-surface-border bg-white px-2.5 py-1.5"
          >
            <option value="free_trial">Free Trial</option>
            <option value="basic">Basic</option>
            <option value="standard">Standard</option>
            <option value="premium">Premium</option>
          </select>
          <input
            type="text"
            value={adjustReason}
            onChange={(e) => setAdjustReason(e.target.value)}
            placeholder="Adjustment reason (recorded in audit log)..."
            className="flex-1 rounded-md border border-surface-border px-3 py-1.5"
          />
          <Button type="submit" size="sm" variant="outline">Search</Button>
        </form>
      </Card>

      {/* View Tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            { id: 'subscriptions', label: `Subscriptions (${subs.length})` },
            { id: 'customers', label: `All Customers (${customers.length})` },
            { id: 'payments', label: `Payments (${payments.length})` },
          ] as const
        ).map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? 'primary' : 'outline'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading customer subscriptions...</p>
      ) : tab === 'customers' ? (
        customers.length === 0 ? (
          <EmptyState title="No Customers Found" description="Registered customers appear here." />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">KYC Status</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Today Usage</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {customers.map((c) => (
                  <tr key={String(c.user_id)}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy">{String(c.full_name)}</p>
                      <p className="text-[11px] text-ink-muted">{String(c.email)} {String(c.mobile_number)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge variant={c.kyc_status === 'approved' ? 'success' : 'warning'}>
                        {String(c.kyc_status)}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">{String(c.plan_name)} ({String(c.subscription_status)})</td>
                    <td className="px-4 py-3 font-mono">{String(c.downloads_used_today)} / {String(c.daily_download_limit)}</td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      <Button size="sm" variant="outline" onClick={() => void handleViewDownloads(String(c.user_id))}>
                        <History className="mr-1 h-3 w-3" /> Downloads
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleManageUser(String(c.user_id), 'activate', adjustPlan)}>
                        Activate {adjustPlan.toUpperCase()}
                      </Button>
                      {c.account_status === 'suspended' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const token = (await user?.getIdToken()) || undefined;
                            await apiClient.adminKycAndSubs.reactivateCustomer(String(c.user_id), 'Reactivated from Admin Subscriptions', token);
                            await load();
                          }}
                        >
                          Reactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const token = (await user?.getIdToken()) || undefined;
                            await apiClient.adminKycAndSubs.suspendCustomer(String(c.user_id), 'Suspended from Admin Subscriptions', token);
                            await load();
                          }}
                        >
                          Suspend
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : tab === 'payments' ? (
        payments.length === 0 ? (
          <EmptyState title="No Payments Recorded" description="Subscription payments appear here." />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Transaction</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {payments.map((p) => (
                  <tr key={String(p.transaction_id)}>
                    <td className="px-4 py-3 font-mono text-[11px]">{String(p.receipt_number || p.transaction_id)}</td>
                    <td className="px-4 py-3">{String(p.customer_name)}</td>
                    <td className="px-4 py-3">{String(p.plan_code).toUpperCase()}</td>
                    <td className="px-4 py-3 font-semibold">₹{String(p.amount_inr)}</td>
                    <td className="px-4 py-3">{String(p.payment_method).toUpperCase()}</td>
                    <td className="px-4 py-3">
                      <StatusBadge variant={p.payment_status === 'paid' ? 'success' : 'danger'}>
                        {String(p.payment_status)}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : subs.length === 0 ? (
        <EmptyState title="No Customer Subscriptions Yet" description="Subscriptions appear after KYC-approved users activate a trial or complete payment." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Today Usage</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {subs
                .filter((s) => {
                  const st = String(s.status || '').toLowerCase();
                  const pc = String(s.plan_code || '').toLowerCase();
                  if (subFilter === 'all') return true;
                  if (subFilter === 'free_trial') return pc === 'free_trial';
                  if (subFilter === 'paid') return pc !== 'free_trial';
                  return st === subFilter;
                })
                .map((s) => (
                <tr key={String(s.subscription_id)}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-navy">{String(s.full_name || s.user_id)}</p>
                    <p className="text-[11px] text-ink-muted">{String(s.email || '')} {String(s.mobile_number || '')}</p>
                  </td>
                  <td className="px-4 py-3">{String(s.plan_name)}</td>
                  <td className="px-4 py-3 font-mono">
                    {String(s.downloads_used_today ?? 0)} / {String(s.daily_download_limit)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">{String(s.expires_at).slice(0, 10)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge variant={s.status === 'active' ? 'success' : 'neutral'}>
                        {String(s.status)}
                      </StatusBadge>
                      {Boolean(s.admin_adjusted) && (
                        <StatusBadge variant="teal">Admin-Adjusted</StatusBadge>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => setSelectedSub(s)}>
                        Details
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleViewDownloads(String(s.user_id))}>
                        History
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleManageUser(String(s.user_id), 'extend', undefined, 30)}>
                        Extend +30d
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleManageUser(String(s.user_id), 'change_plan', adjustPlan)}>
                        Set {adjustPlan.toUpperCase()}
                      </Button>
                      {s.status === 'active' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleManageUser(String(s.user_id), 'suspend')}
                        >
                          Suspend
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleManageUser(String(s.user_id), 'reactivate')}
                        >
                          Reactivate
                        </Button>
                      )}
                      {s.status !== 'cancelled' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleManageUser(String(s.user_id), 'cancel')}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {selectedSub && (
        <Card className="border-navy/30 bg-surface-muted p-5 text-xs">
          <div className="flex items-center justify-between border-b border-surface-border pb-2">
            <h2 className="text-sm font-semibold text-navy">
              Subscription Details — {String(selectedSub.full_name || selectedSub.user_id)}
            </h2>
            <Button size="sm" variant="outline" onClick={() => setSelectedSub(null)}>
              Close
            </Button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <span className="text-ink-muted">Subscription ID</span>
              <p className="font-mono font-semibold text-navy">{String(selectedSub.subscription_id)}</p>
            </div>
            <div>
              <span className="text-ink-muted">Plan &amp; Status</span>
              <p className="font-semibold text-navy">
                {String(selectedSub.plan_name)} ({String(selectedSub.status)})
              </p>
            </div>
            <div>
              <span className="text-ink-muted">Daily Allowance</span>
              <p className="font-mono font-semibold text-navy">
                {String(selectedSub.downloads_used_today ?? 0)} / {String(selectedSub.daily_download_limit)} per day
              </p>
            </div>
            <div>
              <span className="text-ink-muted">Start Date</span>
              <p className="font-mono text-navy">{String(selectedSub.started_at).slice(0, 19).replace('T', ' ')}</p>
            </div>
            <div>
              <span className="text-ink-muted">Expiry Date</span>
              <p className="font-mono text-navy">{String(selectedSub.expires_at).slice(0, 19).replace('T', ' ')}</p>
            </div>
            <div>
              <span className="text-ink-muted">Adjustment Reason</span>
              <p className="text-navy">{String(selectedSub.adjustment_reason || 'Standard activation')}</p>
            </div>
          </div>
          <div className="mt-3">
            <p className="font-semibold text-navy">Connected Payments</p>
            {payments.filter((p) => p.user_id === selectedSub.user_id).length === 0 ? (
              <p className="mt-1 text-ink-muted">No payment transactions recorded for this customer.</p>
            ) : (
              <div className="mt-1 space-y-1">
                {payments
                  .filter((p) => p.user_id === selectedSub.user_id)
                  .map((p) => (
                    <div key={String(p.transaction_id)} className="flex justify-between rounded border border-surface-border bg-white p-2">
                      <span className="font-mono">{String(p.receipt_number || p.transaction_id)}</span>
                      <span>₹{String(p.amount_inr)} · {String(p.payment_method)} · {String(p.payment_status)}</span>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </Card>
      )}

      {userDownloads && (
        <Card className="border-teal/40 bg-surface-muted p-5 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-navy">Download History — {userDownloads.userId}</h2>
            <Button size="sm" variant="outline" onClick={() => setUserDownloads(null)}>Close</Button>
          </div>
          {userDownloads.rows.length === 0 ? (
            <p className="mt-2 text-ink-muted">No downloads recorded for this user.</p>
          ) : (
            <div className="mt-3 space-y-1.5">
              {userDownloads.rows.map((d) => (
                <div key={String(d.download_id)} className="flex items-center justify-between rounded border border-surface-border bg-white p-2">
                  <span>{String(d.resource_title || d.resource_id)} ({String(d.file_format)})</span>
                  <span className="font-mono text-[11px] text-ink-muted">{String(d.status)} · {String(d.timestamp).slice(0, 19)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
