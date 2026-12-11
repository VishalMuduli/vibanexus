'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminResourcesVerificationPage() {
  const [items, setItems] = useState<CatalogueResource[]>([]);
  const [notes, setNotes] = useState('Verified source URL, format, and metadata.');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.admin.listResources({ page_size: 50 });
      setItems(res.items.filter((r) => r.verification_status !== 'verified'));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load verification queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleVerify = async (id: string) => {
    setError(null);
    try {
      await apiClient.admin.manualVerifyResource(id, { status: 'verified', notes });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Verification failed.');
    }
  };

  const handleReject = async (id: string) => {
    setError(null);
    try {
      await apiClient.adminResourcesExt.rejectResource(id, notes || 'Rejected during review.');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Rejection failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy">Resource Verification Queue</h1>
          <p className="mt-1 text-xs text-ink-muted">Review unverified catalogue resources before publication.</p>
        </div>
        <Link href="/admin/resources" className="text-xs font-medium text-teal hover:underline">All Resources</Link>
      </div>

      <Card className="p-4 text-xs">
        <label className="mb-1 block font-medium text-navy">Verification / Rejection Notes</label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-md border border-surface-border px-3 py-2"
        />
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading verification queue...</p>
      ) : items.length === 0 ? (
        <EmptyState title="No Unverified Resources" description="All registered resources have been reviewed." />
      ) : (
        <div className="space-y-3">
          {items.map((r) => (
            <Card key={r.id} className="flex flex-wrap items-center justify-between gap-4 p-4 text-xs">
              <div>
                <Link href={`/admin/resources/${r.id}`} className="font-semibold text-navy hover:text-teal">
                  {r.title}
                </Link>
                <p className="mt-0.5 text-ink-muted">{r.category} · {r.source_agency} · {r.file_format}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge variant="warning">{r.verification_status}</StatusBadge>
                <Button size="sm" onClick={() => void handleVerify(r.id)}>Verify</Button>
                <Button size="sm" variant="outline" onClick={() => void handleReject(r.id)}>Reject</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
