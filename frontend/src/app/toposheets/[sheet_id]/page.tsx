'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ToposheetRecord } from '@/types';
import { ToposheetFootprintMap } from '@/components/toposheets/ToposheetFootprintMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function ToposheetDetailPage() {
  const params = useParams<{ sheet_id: string }>();
  const [sheet, setSheet] = useState<ToposheetRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.sheet_id) return;
    apiClient.toposheets
      .get(params.sheet_id)
      .then(setSheet)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load sheet.'));
  }, [params?.sheet_id]);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link href="/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Toposheet Library
        </Link>
        <div className="mt-4"><ErrorMessage message={error} /></div>
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <LoadingSkeleton count={1} />
      </div>
    );
  }

  const canDownload =
    ['official_download', 'authorized_hosted'].includes(sheet.access_type) &&
    Boolean(sheet.authorized_download_url);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Toposheets', href: '/toposheets' },
          { label: sheet.sheet_number },
        ]}
      />

      {/* A. Sheet Overview */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{sheet.sheet_number}</StatusBadge>
          {sheet.scale ? <StatusBadge variant="teal">{sheet.scale}</StatusBadge> : null}
          <StatusBadge variant={sheet.verification_status === 'verified' ? 'success' : 'warning'}>
            {sheet.verification_status}
          </StatusBadge>
          <StatusBadge variant={sheet.availability_status === 'available' ? 'success' : 'neutral'}>
            {sheet.availability_status}
          </StatusBadge>
        </div>

        <h1 className="mt-3 text-2xl font-bold text-navy">
          {sheet.sheet_name || `Toposheet ${sheet.sheet_number}`}
        </h1>

        <dl className="mt-5 grid gap-4 border-t border-surface-border pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Series</dt>
            <dd className="mt-1 text-ink">{sheet.map_series || 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Edition & Year</dt>
            <dd className="mt-1 text-ink">
              {[sheet.edition, sheet.publication_year].filter(Boolean).join(' • ') || 'Not available'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Geographic Coverage</dt>
            <dd className="mt-1 text-ink">
              {[sheet.district, sheet.state, sheet.country].filter(Boolean).join(', ')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">CRS / EPSG</dt>
            <dd className="mt-1 font-mono text-ink">
              {[sheet.crs, sheet.epsg_code].filter(Boolean).join(' / ') || 'Not available'}
            </dd>
          </div>
        </dl>
      </Card>

      {/* B. Geographic Coverage */}
      {sheet.footprint_geojson || sheet.bounding_box ? (
        <Card className="p-6">
          <h2 className="mb-3 text-base font-semibold text-navy">Verified Sheet Footprint</h2>
          <ToposheetFootprintMap sheets={[sheet]} selectedSheetId={sheet.sheet_id} />
        </Card>
      ) : null}

      {/* C, D, E. Formats, Source & Licensing, Availability */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6 text-sm">
          <h2 className="text-base font-semibold text-navy">File & Format Information</h2>
          <dl className="mt-3 space-y-2 text-ink-muted">
            <div className="flex justify-between">
              <dt>Available Formats:</dt>
              <dd className="font-mono text-navy">{sheet.available_formats.join(', ') || 'Not available'}</dd>
            </div>
            <div className="flex justify-between">
              <dt>File Size:</dt>
              <dd className="text-navy">{sheet.file_size || 'Not available'}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Access Type:</dt>
              <dd className="font-medium text-navy">{sheet.access_type.replace('_', ' ')}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-6 text-sm">
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-navy">
            <ShieldCheck className="h-4 w-4 text-teal" /> Source & Licensing
          </h2>
          <p className="mt-2 text-xs text-ink-muted">
            <strong>Organization:</strong> {sheet.organization}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            <strong>Licence:</strong> {sheet.licence}
          </p>
          {sheet.access_restrictions ? (
            <p className="mt-1 text-xs text-amber-800">{sheet.access_restrictions}</p>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={sheet.official_source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy-light"
            >
              Visit Official Source <ExternalLink className="h-3.5 w-3.5" />
            </a>
            {canDownload && sheet.authorized_download_url ? (
              <a
                href={sheet.authorized_download_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-xs font-medium text-white hover:bg-teal-dark"
              >
                <Download className="h-3.5 w-3.5" /> Authorized Download
              </a>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
