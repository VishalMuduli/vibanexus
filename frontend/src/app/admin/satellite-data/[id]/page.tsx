'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Globe, RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SatelliteProductRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminSatelliteDetailPage() {
  const params = useParams<{ id: string }>();
  const [product, setProduct] = useState<SatelliteProductRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin.satelliteData
      .get(params.id)
      .then(setProduct)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load product.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!product) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/satellite-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Satellite Data
        </Link>
        <Link href={`/admin/satellite-data/${product.resource_id}/edit`} className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy">
          Edit Product
        </Link>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant="navy">{product.file_format}</StatusBadge>
          <StatusBadge variant={product.verification_status === 'verified' ? 'success' : 'warning'}>
            {product.verification_status}
          </StatusBadge>
          <StatusBadge variant={product.resource_status === 'published' ? 'teal' : 'neutral'}>
            {product.resource_status}
          </StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{product.title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{product.description}</p>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-surface-border pt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiClient.admin.satelliteData
                .verify(product.resource_id, { status: 'verified', notes: 'Verified by admin.' })
                .then(setProduct)
            }
          >
            <CheckCircle2 className="h-4 w-4" /> Mark Verified
          </Button>
          <Button size="sm" variant="outline" onClick={() => apiClient.admin.satelliteData.checkAvailability(product.resource_id).then(setProduct)}>
            <RefreshCw className="h-4 w-4" /> Check Availability
          </Button>
          {product.verification_status === 'verified' && product.resource_status !== 'published' ? (
            <Button size="sm" onClick={() => apiClient.admin.satelliteData.publish(product.resource_id).then(setProduct)}>
              <Globe className="h-4 w-4" /> Publish
            </Button>
          ) : null}
          {product.resource_status === 'published' ? (
            <Button size="sm" variant="outline" onClick={() => apiClient.admin.satelliteData.unpublish(product.resource_id).then(setProduct)}>
              Unpublish
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
