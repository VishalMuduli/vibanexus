'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Compass, Download, FileText, Lock, Receipt, ShieldCheck, User } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { UserDashboardSummary } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function UserSubscriptionDashboardPage() {
  const { user, role } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const [data, setData] = useState<UserDashboardSummary | null>(null);
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null);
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

  const handleViewReceipt = async (transactionId: string) => {
    try {
      const r = await apiClient.subscriptions.getReceipt(transactionId);
      setReceipt(r);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load payment receipt.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'My Subscription Dashboard' }]} />
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1>My Customer Dashboard</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Track your Aadhaar &amp; PAN verification, active subscription validity, daily IST download usage, and receipts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/profile?tab=verification">
            <Button variant="outline" size="sm">Upload Identity Documents</Button>
          </Link>
          <Link href="/profile?tab=verification">
            <Button variant="outline" size="sm">Verification Status</Button>
          </Link>
          <Link href="/profile?tab=subscription">
            <Button size="sm">Purchase / Renew Plan</Button>
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {isAdmin && (
        <Card className="mb-6 border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
          <p className="font-semibold">
            Administrator Unlimited Access — KYC verification, subscription plans, and daily download quotas are bypassed for Admin/Super Admin accounts.
          </p>
        </Card>
      )}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading dashboard...</p>
      ) : (
        data && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* CARD 1 — Identity Verification */}
              <Card className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">CARD 1 — Identity Verification</p>
                  <div className="mt-2">
                    <StatusBadge variant={data.kyc_status === 'approved' ? 'success' : data.kyc_status === 'rejected' || data.kyc_status === 'suspended' ? 'danger' : 'warning'}>
                      <ShieldCheck className="mr-1 h-3 w-3" /> {data.kyc_status.replace(/_/g, ' ').toUpperCase()}
                    </StatusBadge>
                  </div>
                  {(data.masked_aadhaar || data.masked_pan) && (
                    <div className="mt-2 space-y-0.5 font-mono text-[11px] text-ink-muted">
                      {data.masked_aadhaar && <p>Aadhaar: {data.masked_aadhaar}</p>}
                      {data.masked_pan && <p>PAN: {data.masked_pan}</p>}
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/profile?tab=verification">
                    <Button size="sm" variant="outline">Upload Documents</Button>
                  </Link>
                </div>
              </Card>

              {/* CARD 2 — Subscription */}
              <Card className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">CARD 2 — Subscription</p>
                  <p className="mt-1 text-xl font-bold text-navy">
                    {isAdmin ? 'Admin Unlimited' : data.subscription ? data.subscription.plan_name : 'No Active Plan'}
                  </p>
                  {isAdmin ? (
                    <p className="mt-1 text-[11px] text-emerald-700">Status: UNRESTRICTED — All resources and downloads enabled.</p>
                  ) : data.subscription ? (
                    <div className="mt-1 space-y-0.5 text-[11px] text-ink-muted">
                      <p>Status: <strong className="text-navy">{data.subscription.status.toUpperCase()}</strong></p>
                      <p>Start: {data.subscription.started_at.slice(0, 10)}</p>
                      <p>Expires: {data.subscription.expires_at.slice(0, 10)} ({Math.max(0, Math.ceil((new Date(data.subscription.expires_at).getTime() - Date.now()) / 86400000))}d left)</p>
                    </div>
                  ) : (
                    <p className="mt-1 text-[11px] text-ink-muted">Status: INACTIVE — Choose a plan to start downloading.</p>
                  )}
                </div>
                <div className="mt-3">
                  <Link href="/profile?tab=subscription">
                    <Button size="sm">{data.subscription ? 'Upgrade / Renew Subscription' : 'Purchase Subscription'}</Button>
                  </Link>
                </div>
              </Card>

              {/* CARD 3 — Daily Download Usage */}
              <Card className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">CARD 3 — Daily Download Usage</p>
                  <p className="mt-1 text-2xl font-bold text-navy">
                    {isAdmin ? 'Unlimited' : `${data.downloads_used_today} / ${data.daily_limit}`}
                  </p>
                  <div className="mt-1 space-y-0.5 text-[11px] text-ink-muted">
                    <p>Daily Limit: <strong className="text-navy">{isAdmin ? 'Unlimited' : data.daily_limit}</strong></p>
                    <p>Used Today: <strong className="text-navy">{data.downloads_used_today}</strong></p>
                    <p className="flex items-center gap-1 text-teal">
                      <Download className="h-3.5 w-3.5" /> Remaining: <strong>{isAdmin ? 'Unlimited' : data.remaining_today}</strong>
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[10px] text-ink-muted">
                  Next Reset: {data.next_reset_at_ist.slice(0, 16).replace('T', ' ')} IST
                </p>
              </Card>

              {/* CARD 4 — Account Status */}
              <Card className="flex flex-col justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">CARD 4 — Account Status</p>
                  <p className="mt-1 text-xl font-bold text-navy">
                    {(data.account_status || 'active').toUpperCase()}
                  </p>
                  <div className="mt-1 space-y-0.5 text-[11px] text-ink-muted">
                    <p>Verification: <strong className="text-navy">{data.kyc_status === 'approved' ? 'Verified' : 'Unverified'}</strong></p>
                    <p>Free Trial: <strong className="text-navy">{data.free_trial_used ? 'Claimed' : 'Eligible on Approval'}</strong></p>
                    <p>Activity: <strong className="text-navy">{data.download_history?.length ?? 0} recent download(s)</strong></p>
                  </div>
                </div>
                <div className="mt-3">
                  <Link href="/profile?tab=verification" className="text-xs font-medium text-teal hover:underline">
                    View Verification Details →
                  </Link>
                </div>
              </Card>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <User className="h-4 w-4 text-teal" /> My Profile
                </h2>
                <div className="mt-2 space-y-1 text-ink-muted">
                  <p>Name: <strong className="text-navy">{data.full_name || '—'}</strong></p>
                  <p>Email: <strong className="text-navy">{data.email || '—'}</strong></p>
                  <p>Mobile: <strong className="text-navy">{data.mobile_number || '—'}</strong></p>
                </div>
                <div className="mt-3">
                  <Link href="/profile" className="font-medium text-teal hover:underline">Manage Profile →</Link>
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Compass className="h-4 w-4 text-teal" /> Available GIS Resources
                </h2>
                <p className="mt-2 text-ink-muted">
                  Browse Survey of India Toposheets, Shapefiles, GeoJSON, GeoTIFF, DEM, and PDF maps.
                </p>
                <div className="mt-3 flex gap-3">
                  <Link href="/explore" className="font-medium text-teal hover:underline">Explore Catalogue →</Link>
                  <Link href="/download-history" className="font-medium text-navy hover:underline">Download History →</Link>
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Lock className="h-4 w-4 text-teal" /> Account Security
                </h2>
                <div className="mt-2 space-y-1 text-ink-muted">
                  <p>Account Status: <strong className="text-navy">{(data.account_status || 'active').toUpperCase()}</strong></p>
                  <p>Identity Lock: <strong className="text-navy">{data.kyc_status === 'approved' ? 'Verified & Locked' : 'Pending'}</strong></p>
                </div>
                <div className="mt-3">
                  <Link href="/account-settings" className="font-medium text-teal hover:underline">Security Settings →</Link>
                </div>
              </Card>
            </div>

            {data.subscription && data.remaining_today === 0 && (
              <Card className="border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                You have reached your daily download limit. Your download access will reset at 12:00 AM IST.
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
                        <div className="flex items-center gap-2">
                          {p.payment_status === 'paid' && (
                            <Button size="sm" variant="outline" onClick={() => void handleViewReceipt(p.transaction_id)}>
                              <Receipt className="mr-1 h-3 w-3" /> Receipt
                            </Button>
                          )}
                          <StatusBadge variant={p.payment_status === 'paid' ? 'success' : 'danger'}>
                            {p.payment_status}
                          </StatusBadge>
                        </div>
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

            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Download className="h-4 w-4 text-teal" /> Download History ({data.download_history?.length ?? 0})
                </h2>
                {!data.download_history || data.download_history.length === 0 ? (
                  <p className="mt-2 text-ink-muted">No downloads recorded yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.download_history.map((d) => (
                      <div key={d.download_id} className="flex items-center justify-between rounded border border-surface-border p-2.5">
                        <div>
                          <p className="font-medium text-navy">{d.resource_title || d.resource_id}</p>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {d.file_name || d.file_format} · {String(d.timestamp).slice(0, 19).replace('T', ' ')}
                          </p>
                        </div>
                        <StatusBadge variant={d.status === 'completed' ? 'success' : d.status === 'failed' || d.status === 'denied' ? 'danger' : 'warning'}>
                          {d.status}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-5 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <FileText className="h-4 w-4 text-teal" /> Uploaded Files ({data.uploaded_files?.length ?? 0})
                </h2>
                {!data.uploaded_files || data.uploaded_files.length === 0 ? (
                  <p className="mt-2 text-ink-muted">No uploaded files.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {data.uploaded_files.map((f) => (
                      <div key={f.file_id} className="flex items-center justify-between rounded border border-surface-border p-2.5">
                        <div>
                          <p className="font-medium text-navy">{f.original_filename}</p>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {f.detected_format} · {(f.file_size_bytes / 1024).toFixed(1)} KB
                          </p>
                        </div>
                        <StatusBadge variant="neutral">{f.created_at.slice(0, 10)}</StatusBadge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {receipt && (
              <Card className="border-teal/40 bg-surface-muted p-5 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-navy">Payment Receipt — {String(receipt.receipt_number || receipt.transaction_id)}</h2>
                  <Button size="sm" variant="outline" onClick={() => setReceipt(null)}>Close</Button>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <p>Customer: <strong>{String(receipt.customer_name)}</strong></p>
                  <p>Email: <strong>{String(receipt.customer_email)}</strong></p>
                  <p>Plan: <strong>{String(receipt.plan_name)}</strong> ({String(receipt.validity_days)} days)</p>
                  <p>Amount Paid: <strong>₹{String(receipt.amount_inr)}</strong></p>
                  <p>Method: <strong>{String(receipt.payment_method).toUpperCase()}</strong></p>
                  <p>Transaction ID: <strong className="font-mono">{String(receipt.transaction_id)}</strong></p>
                </div>
              </Card>
            )}
          </div>
        )
      )}
    </div>
  );
}
