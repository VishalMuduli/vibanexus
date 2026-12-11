'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Bookmark, Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { SatelliteProductRecord } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function SatelliteProductDetailPage() {
  const params = useParams<{ resource_id: string }>();
  const { user } = useAuth();
  const [product, setProduct] = useState<SatelliteProductRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!params?.resource_id) return;
    apiClient.satelliteData
      .get(params.resource_id)
      .then(setProduct)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load product.'));
  }, [params?.resource_id]);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link href="/satellite-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Satellite Data Library
        </Link>
        <div className="mt-4"><ErrorMessage message={error} /></div>
      </div>
    );
  }

  if (!product) {
    return <div className="mx-auto max-w-4xl px-4 py-10"><LoadingSkeleton count={1} /></div>;
  }

  const canDownload =
    product.download_available &&
    Boolean(product.authorized_download_url) &&
    product.access_type !== 'restricted';

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Satellite Data', href: '/satellite-data' },
          { label: product.title },
        ]}
      />

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{product.file_format}</StatusBadge>
          {product.spatial_resolution ? <StatusBadge variant="teal">{product.spatial_resolution}</StatusBadge> : null}
          <StatusBadge variant={product.verification_status === 'verified' ? 'success' : 'warning'}>
            {product.verification_status}
          </StatusBadge>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-navy">{product.title}</h1>
        <p className="mt-2 text-sm text-ink-muted">{product.description}</p>

        <dl className="mt-6 grid gap-4 border-t border-surface-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Mission / Satellite / Sensor</dt>
            <dd className="mt-1 font-medium text-navy">
              {[product.mission_name, product.satellite_name, product.sensor_name].filter(Boolean).join(' • ') || 'Not available'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Acquisition Date</dt>
            <dd className="mt-1 text-ink">{product.acquisition_date || 'Not available'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">CRS / EPSG</dt>
            <dd className="mt-1 font-mono text-ink">
              {[product.crs, product.epsg_code].filter(Boolean).join(' / ') || 'Not available'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Bands & Dimensions</dt>
            <dd className="mt-1 text-ink">
              {product.band_count ? `${product.band_count} bands` : 'Not available'}
              {product.raster_dimensions ? ` • ${product.raster_dimensions}` : ''}
            </dd>
          </div>
        </dl>

        <div className="mt-5 rounded-md border border-surface-border bg-surface-muted p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <ShieldCheck className="h-4 w-4 text-teal" /> Official Source & Licensing
          </p>
          <p className="mt-1 text-ink-muted"><strong>Organization:</strong> {product.source_agency}</p>
          <p className="mt-0.5 text-ink-muted"><strong>Licence:</strong> {product.licence}</p>
          <p className="mt-0.5 text-ink-muted"><strong>Attribution:</strong> {product.attribution}</p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-surface-border pt-5">
          <a
            href={product.official_source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
          >
            Open Official Source <ExternalLink className="h-4 w-4" />
          </a>

          {canDownload && product.authorized_download_url ? (
            <a
              href={product.authorized_download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-sm font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-4 w-4" /> Authorized Download
            </a>
          ) : null}

          {user ? (
            <button
              type="button"
              onClick={() => apiClient.users.saveResource(product.resource_id).then(() => setSaved(true))}
              className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-navy hover:border-teal"
            >
              <Bookmark className="h-4 w-4 text-teal" /> {saved ? 'Saved' : 'Save Resource'}
            </button>
          ) : null}
        </div>
      </Card>

      {product.footprint_geojson ? (
        <Card className="p-6">
          <h2 className="mb-3 text-base font-semibold text-navy">Verified Scene Footprint</h2>
          <IndiaGisMap geojsonOverlay={product.footprint_geojson} />
        </Card>
      ) : null}
    </div>
  );
}
