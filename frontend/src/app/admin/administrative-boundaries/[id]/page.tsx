'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { BoundaryRecord } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminBoundaryDetailPage() {
  const params = useParams<{ id: string }>();
  const boundaryId = params.id;
  const [record, setRecord] = useState<BoundaryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.admin.boundaries.get(boundaryId);
      setRecord(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load boundary.');
    } finally {
      setLoading(false);
    }
  }, [boundaryId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: () => Promise<BoundaryRecord>) => {
    setError(null);
    try {
      const updated = await fn();
      setRecord(updated);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    }
  };

  if (loading) return <p className="text-sm text-ink-muted">Loading boundary details...</p>;
  if (!record) return <ErrorMessage message={error || 'Boundary not found.'} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-navy">{record.name}</h1>
            <StatusBadge variant={record.is_published ? 'success' : 'teal'}>{record.status}</StatusBadge>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            ID: {record.boundary_id} · Level: {record.level.replace(/_/g, ' ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void runAction(() => apiClient.admin.boundaries.validate(record.boundary_id))}>
            Validate Geometry
          </Button>
          {!record.is_verified && (
            <Button variant="outline" size="sm" onClick={() => void runAction(() => apiClient.admin.boundaries.verify(record.boundary_id))}>
              Verify
            </Button>
          )}
          {record.is_verified && !record.is_published && (
            <Button size="sm" onClick={() => void runAction(() => apiClient.admin.boundaries.publish(record.boundary_id))}>
              Publish
            </Button>
          )}
          {record.status !== 'archived' && (
            <Button variant="outline" size="sm" onClick={() => void runAction(() => apiClient.admin.boundaries.archive(record.boundary_id))}>
              Archive
            </Button>
          )}
          <Link href="/admin/administrative-boundaries" className="self-center text-xs font-medium text-teal hover:underline">
            Back
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      {record.geometry && (
        <IndiaGisMap
          geojsonOverlay={{
            type: 'Feature',
            properties: { name: record.name },
            geometry: record.geometry,
          }}
        />
      )}

      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Metadata & Validation</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-ink-muted">State / District</dt>
            <dd className="font-medium text-navy">{[record.state_name, record.district_name].filter(Boolean).join(' / ') || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Official Code</dt>
            <dd className="font-mono text-navy">{record.official_code || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Area</dt>
            <dd className="font-mono text-navy">{record.area_sq_km != null ? `${record.area_sq_km} sq km` : '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Source</dt>
            <dd className="text-navy">{record.source_name || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Geometry Valid</dt>
            <dd className="text-navy">{record.validation_report?.geometry_valid ? 'Valid' : 'No / Invalid'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">CRS</dt>
            <dd className="font-mono text-navy">{record.crs || 'EPSG:4326'}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
