'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Globe, RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ToposheetRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminToposheetDetailPage() {
  const params = useParams<{ id: string }>();
  const [sheet, setSheet] = useState<ToposheetRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin.toposheets
      .get(params.id)
      .then(setSheet)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load sheet.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!sheet) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Toposheets
        </Link>
        <Link href={`/admin/toposheets/${sheet.sheet_id}/edit`} className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy">
          Edit Sheet
        </Link>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant="navy">{sheet.sheet_number}</StatusBadge>
          <StatusBadge variant={sheet.verification_status === 'verified' ? 'success' : 'warning'}>
            {sheet.verification_status}
          </StatusBadge>
          <StatusBadge variant={sheet.resource_status === 'published' ? 'teal' : 'neutral'}>
            {sheet.resource_status}
          </StatusBadge>
          <StatusBadge variant={sheet.availability_status === 'available' ? 'success' : 'neutral'}>
            {sheet.availability_status}
          </StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{sheet.sheet_name || `Toposheet ${sheet.sheet_number}`}</h2>
        <p className="mt-1 text-xs text-ink-muted">{sheet.official_source_url}</p>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-surface-border pt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiClient.admin.toposheets
                .verify(sheet.sheet_id, { status: 'verified', notes: 'Verified by admin.' })
                .then(setSheet)
            }
          >
            <CheckCircle2 className="h-4 w-4" /> Mark Verified
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => apiClient.admin.toposheets.checkAvailability(sheet.sheet_id).then(setSheet)}
          >
            <RefreshCw className="h-4 w-4" /> Check Availability
          </Button>
          {sheet.verification_status === 'verified' && sheet.resource_status !== 'published' ? (
            <Button size="sm" onClick={() => apiClient.admin.toposheets.publish(sheet.sheet_id).then(setSheet)}>
              <Globe className="h-4 w-4" /> Publish
            </Button>
          ) : null}
          {sheet.resource_status === 'published' ? (
            <Button size="sm" variant="outline" onClick={() => apiClient.admin.toposheets.unpublish(sheet.sheet_id).then(setSheet)}>
              Unpublish
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
