'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Bookmark, Download, ExternalLink, Printer, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { MapExportRecord, MapGalleryRecord } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function MapDetailPage() {
  const params = useParams<{ map_id: string }>();
  const { user } = useAuth();
  const [map, setMap] = useState<MapGalleryRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [exportStatus, setExportStatus] = useState<MapExportRecord | null>(null);

  useEffect(() => {
    if (!params?.map_id) return;
    apiClient.maps
      .get(params.map_id)
      .then(setMap)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load map.'));
  }, [params?.map_id]);

  const handleExport = async () => {
    if (!map || !user) return;
    try {
      const res = await apiClient.maps.requestExport(map.map_id, {
        export_format: 'PDF',
        page_size: map.layout_configuration?.page_size || 'A4',
        orientation: map.layout_configuration?.orientation || 'landscape',
        dpi: 150,
      });
      setExportStatus(res);
    } catch {
      // Handled via exportStatus
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link href="/map-gallery" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Map Gallery
        </Link>
        <div className="mt-4"><ErrorMessage message={error} /></div>
      </div>
    );
  }

  if (!map) return <div className="mx-auto max-w-4xl px-4 py-10"><LoadingSkeleton count={1} /></div>;

  const canDownload =
    map.download_available && Boolean(map.authorized_download_url) && map.access_type !== 'restricted';

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Map Gallery', href: '/map-gallery' },
          { label: map.title },
        ]}
      />

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{map.map_type}</StatusBadge>
          <StatusBadge variant="teal">{map.map_category}</StatusBadge>
          <StatusBadge variant={map.verification_status === 'verified' ? 'success' : 'warning'}>
            {map.verification_status}
          </StatusBadge>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-navy">{map.title}</h1>
        <p className="mt-2 text-sm text-ink-muted">{map.description}</p>

        <dl className="mt-6 grid gap-4 border-t border-surface-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Geographic Coverage</dt>
            <dd className="mt-1 text-ink">{[map.district, map.state, map.country].filter(Boolean).join(', ')}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">CRS / Scale</dt>
            <dd className="mt-1 font-mono text-ink">
              {[map.epsg_code || map.crs, map.map_scale].filter(Boolean).join(' • ') || 'Not available'}
            </dd>
          </div>
        </dl>

        <div className="mt-5 rounded-md border border-surface-border bg-surface-muted p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <ShieldCheck className="h-4 w-4 text-teal" /> Attribution & Licence
          </p>
          <p className="mt-1 text-ink-muted"><strong>Source:</strong> {map.source_agency}</p>
          <p className="mt-0.5 text-ink-muted"><strong>Licence:</strong> {map.licence}</p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-surface-border pt-5">
          <a
            href={map.official_source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
          >
            Open Source <ExternalLink className="h-4 w-4" />
          </a>

          {canDownload && map.authorized_download_url ? (
            <a
              href={map.authorized_download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-sm font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-4 w-4" /> Download Map
            </a>
          ) : null}

          {user ? (
            <>
              <Button size="sm" variant="outline" onClick={handleExport}>
                <Printer className="h-4 w-4 text-teal" /> Export PDF Layout
              </Button>
              <button
                type="button"
                onClick={() => apiClient.users.saveResource(map.resource_id).then(() => setSaved(true))}
                className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-navy hover:border-teal"
              >
                <Bookmark className="h-4 w-4 text-teal" /> {saved ? 'Saved' : 'Save Map'}
              </button>
            </>
          ) : null}
        </div>

        {exportStatus ? (
          <div className="mt-4 rounded-md border border-surface-border bg-surface-muted p-3 text-xs text-navy">
            <strong>Export Status ({exportStatus.status}):</strong> {exportStatus.message}
          </div>
        ) : null}
      </Card>

      {map.preview_available ? (
        <Card className="p-6">
          <h2 className="mb-3 text-base font-semibold text-navy">Interactive Map Preview</h2>
          <IndiaGisMap geojsonOverlay={map.preview_geojson || null} />
        </Card>
      ) : null}
    </div>
  );
}
