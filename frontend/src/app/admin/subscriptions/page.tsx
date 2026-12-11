'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import type { PlanCode, SubscriptionPlanConfig } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminSubscriptionsPage() {
  const [subs, setSubs] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<SubscriptionPlanConfig[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [subRows, planList] = await Promise.all([
        apiClient.adminKycAndSubs.listSubscriptions(q.trim() || undefined),
        apiClient.subscriptions.listPlans(),
      ]);
      setSubs(subRows);
      setPlans(planList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePlanSave = async (plan: SubscriptionPlanConfig) => {
    setError(null);
    try {
      await apiClient.adminKycAndSubs.updatePlan(plan.plan_code, plan);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Super Admin required to update plan pricing.');
    }
  };

  const handleManageUser = async (userId: string, action: 'activate' | 'suspend', planCode?: PlanCode) => {
    setError(null);
    try {
      await apiClient.adminKycAndSubs.manageUserSubscription(userId, {
        action,
        plan_code: planCode,
        reason: `Admin ${action} via Subscription Management`,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Subscription action failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">Admin Subscription Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Monitor customer subscriptions, IST daily download usage, plan pricing/limits, and export reports.
          </p>
        </div>
        <a
          href={`${env.apiBaseUrl}/admin/subscriptions/export`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-surface-border px-3 py-2 text-xs font-medium text-navy hover:border-teal"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV Report
        </a>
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
          <Button type="submit" size="sm" variant="outline">Search</Button>
        </form>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading customer subscriptions...</p>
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
              {subs.map((s) => (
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
                    <StatusBadge variant={s.status === 'active' ? 'success' : 'neutral'}>
                      {String(s.status)}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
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
                        onClick={() => void handleManageUser(String(s.user_id), 'activate', 'basic')}
                      >
                        Activate Basic
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
