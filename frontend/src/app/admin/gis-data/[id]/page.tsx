'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Globe, RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GISDatasetRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminGisDataDetailPage() {
  const params = useParams<{ id: string }>();
  const [dataset, setDataset] = useState<GISDatasetRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin.gisData
      .get(params.id)
      .then(setDataset)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load dataset.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!dataset) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/gis-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to GIS Data
        </Link>
        <Link href={`/admin/gis-data/${dataset.resource_id}/edit`} className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy">
          Edit Dataset
        </Link>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant="navy">{dataset.file_format}</StatusBadge>
          <StatusBadge variant={dataset.verification_status === 'verified' ? 'success' : 'warning'}>
            {dataset.verification_status}
          </StatusBadge>
          <StatusBadge variant={dataset.resource_status === 'published' ? 'teal' : 'neutral'}>
            {dataset.resource_status}
          </StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{dataset.title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{dataset.description}</p>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-surface-border pt-4">
          <Button size="sm" variant="secondary" onClick={() => apiClient.admin.gisData.validate(dataset.resource_id).then(load)}>
            <CheckCircle2 className="h-4 w-4" /> Validate & Verify
          </Button>
          <Button size="sm" variant="outline" onClick={() => apiClient.admin.gisData.checkAvailability(dataset.resource_id).then(setDataset)}>
            <RefreshCw className="h-4 w-4" /> Check Availability
          </Button>
          {dataset.verification_status === 'verified' && dataset.resource_status !== 'published' ? (
            <Button size="sm" onClick={() => apiClient.admin.gisData.publish(dataset.resource_id).then(setDataset)}>
              <Globe className="h-4 w-4" /> Publish
            </Button>
          ) : null}
          {dataset.resource_status === 'published' ? (
            <Button size="sm" variant="outline" onClick={() => apiClient.admin.gisData.unpublish(dataset.resource_id).then(setDataset)}>
              Unpublish
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
