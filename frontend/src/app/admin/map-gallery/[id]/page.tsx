'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Globe } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { MapGalleryRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminMapDetailPage() {
  const params = useParams<{ id: string }>();
  const [map, setMap] = useState<MapGalleryRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin.maps
      .get(params.id)
      .then(setMap)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load map.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!map) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/map-gallery" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Map Gallery
        </Link>
        <Link href={`/admin/map-gallery/${map.map_id}/edit`} className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy">
          Edit Map
        </Link>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant="navy">{map.map_type}</StatusBadge>
          <StatusBadge variant={map.verification_status === 'verified' ? 'success' : 'warning'}>
            {map.verification_status}
          </StatusBadge>
          <StatusBadge variant={map.publication_status === 'published' ? 'teal' : 'neutral'}>
            {map.publication_status}
          </StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{map.title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{map.description}</p>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-surface-border pt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiClient.admin.maps
                .verify(map.map_id, { status: 'verified', notes: 'Verified by admin.' })
                .then(setMap)
            }
          >
            <CheckCircle2 className="h-4 w-4" /> Mark Verified
          </Button>
          {map.verification_status === 'verified' && map.publication_status !== 'published' ? (
            <Button size="sm" onClick={() => apiClient.admin.maps.publish(map.map_id).then(setMap)}>
              <Globe className="h-4 w-4" /> Publish
            </Button>
          ) : null}
          {map.publication_status === 'published' ? (
            <Button size="sm" variant="outline" onClick={() => apiClient.admin.maps.unpublish(map.map_id).then(setMap)}>
              Unpublish
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
