'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, RotateCcw } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminPaymentsPage() {
  const { user, loading: authLoading } = useAuth();
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [refundReason, setRefundReason] = useState('Customer requested refund');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      setPayments(await apiClient.adminKycAndSubs.listPayments(q.trim() || undefined, token));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load payment transactions.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, q, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRefund = async (transactionId: string) => {
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const res = await apiClient.adminKycAndSubs.refundPayment(
        transactionId,
        { reason: refundReason.trim() || 'Administrative refund' },
        token
      );
      setStatusMsg(`Refund processed: ${String(res.refund_id || transactionId)}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Refund failed.');
    }
  };

  const handleExportExcel = async () => {
    try {
      const token = (await user?.getIdToken()) || undefined;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch(`${env.apiBaseUrl}/admin/subscriptions/export-excel`, { headers });
      if (!resp.ok) throw new Error('Export failed.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vibanexus_payments_report.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-navy">Admin Payment Management</h1>
          <p className="text-xs text-ink-muted">
            Monitor Razorpay transactions, verify statuses, and process authorized refunds.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void handleExportExcel()}>
          <FileSpreadsheet className="mr-1 h-4 w-4" /> Export Excel
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {statusMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by customer name, email, or transaction ID..."
          className="w-full max-w-sm rounded border border-surface-border bg-white px-3 py-1.5 text-xs text-navy"
        />
        <input
          value={refundReason}
          onChange={(e) => setRefundReason(e.target.value)}
          placeholder="Refund reason..."
          className="w-full max-w-xs rounded border border-surface-border bg-white px-3 py-1.5 text-xs text-navy"
        />
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading payment transactions...</p>
      ) : payments.length === 0 ? (
        <EmptyState title="No payment transactions" description="No Razorpay transactions match the current filter." />
      ) : (
        <div className="space-y-3">
          {payments.map((p) => {
            const txId = String(p.transaction_id);
            const status = String(p.payment_status);
            return (
              <Card key={txId} className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
                <div>
                  <p className="font-semibold text-navy">
                    {String(p.customer_name || p.user_id)} · {String(p.plan_code).toUpperCase()} · ₹{String(p.amount_inr)}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                    TX: {txId} · Order: {String(p.razorpay_order_id || p.order_id)} · {String(p.payment_method).toUpperCase()}
                  </p>
                  <p className="text-[11px] text-ink-muted">{String(p.created_at).slice(0, 19).replace('T', ' ')}</p>
                  {p.refund_id ? (
                    <p className="mt-1 font-mono text-[11px] text-amber-700">
                      Refunded ({String(p.refund_id)}): {String(p.refund_reason || '')}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge variant={status === 'paid' ? 'success' : status === 'refunded' ? 'warning' : 'danger'}>
                    {status.toUpperCase()}
                  </StatusBadge>
                  {status === 'paid' && (
                    <Button size="sm" variant="outline" onClick={() => void handleRefund(txId)}>
                      <RotateCcw className="mr-1 h-3 w-3" /> Issue Refund
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
