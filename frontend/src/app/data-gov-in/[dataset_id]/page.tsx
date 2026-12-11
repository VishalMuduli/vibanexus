'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DataGovInDatasetRecord, DataGovInPreviewResponse, DataGovInVersionRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function DataGovInDetailPage() {
  const params = useParams<{ dataset_id: string }>();
  const datasetId = params.dataset_id;

  const [dataset, setDataset] = useState<DataGovInDatasetRecord | null>(null);
  const [preview, setPreview] = useState<DataGovInPreviewResponse | null>(null);
  const [versions, setVersions] = useState<DataGovInVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ds, prev, vers] = await Promise.all([
        apiClient.dataGovIn.getDataset(datasetId),
        apiClient.dataGovIn.getPreview(datasetId),
        apiClient.dataGovIn.getVersions(datasetId),
      ]);
      setDataset(ds);
      setPreview(prev);
      setVersions(vers);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load dataset details.');
    } finally {
      setLoading(false);
    }
  }, [datasetId]);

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
            { label: 'Government Open Data', href: '/data-gov-in' },
            { label: dataset.title },
          ]}
        />
      </div>

      <Card className="mb-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <StatusBadge variant="teal">{dataset.dataset_category}</StatusBadge>
              <StatusBadge variant="success">
                <ShieldCheck className="mr-1 h-3 w-3" /> Verified Official Dataset
              </StatusBadge>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-navy">{dataset.title}</h1>
            <p className="mt-1 text-sm font-medium text-teal">{dataset.publishing_department}</p>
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
                <Download className="h-3.5 w-3.5" /> Download Hosted File ({dataset.file_format})
              </a>
            )}
            <a
              href={dataset.official_dataset_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy/90"
            >
              Open Official Data.gov.in Page <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <dl className="mt-5 grid gap-4 border-t border-surface-border pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-ink-muted">Dataset Identifier</dt>
            <dd className="font-mono text-navy">{dataset.dataset_identifier || 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Format & Size</dt>
            <dd className="text-navy">{dataset.file_format} {dataset.file_size ? `(${dataset.file_size})` : ''}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Geographic Coverage</dt>
            <dd className="text-navy">{dataset.geographic_coverage || dataset.state || 'India'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Licence</dt>
            <dd className="text-navy">{dataset.licence}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Attribution</dt>
            <dd className="text-navy">{dataset.attribution || dataset.publishing_department}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Registered on ViBa Nexus</dt>
            <dd className="font-mono text-navy">{dataset.registration_date.slice(0, 10)}</dd>
          </div>
        </dl>

        {dataset.is_gis_compatible && (
          <div className="mt-4 rounded-md border border-teal/30 bg-teal/5 p-3 text-xs text-navy">
            This dataset uses a GIS-compatible format ({dataset.file_format}).{' '}
            <Link href="/india-gis-explorer" className="font-semibold text-teal underline">
              Explore in India GIS Explorer
            </Link>
          </div>
        )}
      </Card>

      {/* Real Data Preview */}
      <Card className="mb-6 p-5">
        <h2 className="text-base font-semibold text-navy">Dataset Preview</h2>
        {!preview || !preview.preview_available ? (
          <p className="mt-2 text-xs text-ink-muted">
            {preview?.message || 'No inline preview available for this dataset.'}
          </p>
        ) : preview.columns.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
                <tr>
                  {preview.columns.map((col) => (
                    <th key={col} className="px-3 py-2 font-medium">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {preview.rows.map((row, idx) => (
                  <tr key={idx}>
                    {preview.columns.map((col) => (
                      <td key={col} className="px-3 py-2">{String(row[col] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <pre className="mt-3 max-h-80 overflow-auto rounded bg-surface-muted p-3 font-mono text-[11px] text-navy">
            {JSON.stringify(preview.json_preview, null, 2)}
          </pre>
        )}
      </Card>

      {/* Version History */}
      <Card className="p-5">
        <h2 className="text-base font-semibold text-navy">Dataset Version History ({versions.length})</h2>
        {versions.length === 0 ? (
          <p className="mt-2 text-xs text-ink-muted">No version entries recorded.</p>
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
