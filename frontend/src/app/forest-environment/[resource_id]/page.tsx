'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ForestEnvDatasetRecord, ForestEnvVersionRecord } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function ForestEnvironmentDetailPage() {
  const params = useParams<{ resource_id: string }>();
  const resourceId = params.resource_id;

  const [dataset, setDataset] = useState<ForestEnvDatasetRecord | null>(null);
  const [geojson, setGeojson] = useState<Record<string, unknown> | null>(null);
  const [versions, setVersions] = useState<ForestEnvVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ds, prev, vers] = await Promise.all([
        apiClient.forestEnvironment.getDataset(resourceId),
        apiClient.forestEnvironment.getPreview(resourceId),
        apiClient.forestEnvironment.getVersions(resourceId),
      ]);
      setDataset(ds);
      setGeojson(prev.preview_available ? prev.geojson : null);
      setVersions(vers);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load dataset.');
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-ink-muted">Loading dataset...</div>;
  if (!dataset) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8">
        <ErrorMessage message={error || 'Dataset not found or not published.'} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Forest & Environment', href: '/forest-environment' },
            { label: dataset.title },
          ]}
        />
      </div>

      <Card className="mb-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge variant="teal">{dataset.environment_category_label}</StatusBadge>
              <StatusBadge variant="success">
                <ShieldCheck className="mr-1 h-3 w-3" /> Verified Official Resource
              </StatusBadge>
              {dataset.boundary_legal_status && (
                <StatusBadge variant="navy">{dataset.boundary_legal_status.replace(/_/g, ' ')}</StatusBadge>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-navy">{dataset.title}</h1>
            <p className="mt-1 text-sm font-medium text-teal">{dataset.department}</p>
            <p className="mt-2 max-w-3xl text-xs text-ink-muted">{dataset.description}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {dataset.hosted_download_url && (
              <a
                href={dataset.hosted_download_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-xs font-medium text-white hover:bg-teal-dark"
              >
                <Download className="h-3.5 w-3.5" /> Download ({dataset.file_format})
              </a>
            )}
            <a
              href={dataset.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy/90"
            >
              Visit Official Source <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <dl className="mt-5 grid gap-4 border-t border-surface-border pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-ink-muted">State / District</dt>
            <dd className="text-navy">{[dataset.district, dataset.state].filter(Boolean).join(', ') || 'India'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Forest Division / Range / Beat</dt>
            <dd className="text-navy">
              {[dataset.forest_division, dataset.forest_range, dataset.forest_beat].filter(Boolean).join(' / ') || 'Not specified'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">CRS & Format</dt>
            <dd className="font-mono text-navy">{dataset.crs || 'EPSG:4326'} · {dataset.file_format}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Reference Year / Classification</dt>
            <dd className="text-navy">
              {[dataset.reference_year, dataset.classification_system].filter(Boolean).join(' · ') || 'Not specified'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Notification Reference</dt>
            <dd className="text-navy">{dataset.notification_reference || 'Not specified'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Licence & Attribution</dt>
            <dd className="text-navy">{dataset.licence}</dd>
          </div>
        </dl>

        <p className="mt-4 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          Note: GIS boundary visualizations do not replace official gazette notifications, forest settlement records, or legal land records.
        </p>
      </Card>

      {geojson && (
        <div className="mb-6">
          <IndiaGisMap geojsonOverlay={geojson} />
        </div>
      )}

      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">Version History ({versions.length})</h2>
        {versions.length === 0 ? (
          <p className="mt-2 text-xs text-ink-muted">No versions recorded.</p>
        ) : (
          <div className="mt-3 space-y-2 text-xs">
            {versions.map((v) => (
              <div key={v.version_id} className="flex flex-wrap items-center justify-between rounded border border-surface-border p-3">
                <div>
                  <span className="font-semibold text-navy">{v.version_label}</span>
                  <span className="ml-2 text-ink-muted">{v.update_description}</span>
                </div>
                <span className="font-mono text-[11px] text-ink-muted">{v.upload_date.slice(0, 10)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
