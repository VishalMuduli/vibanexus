'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Check, Copy, Download, ExternalLink, Eye, Share2 } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Card } from '@/components/ui/Card';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function ResourceDetailPage() {
  const params = useParams<{ id: string }>();
  const [resource, setResource] = useState<CatalogueResource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!params?.id) return;
    apiClient
      .getResource(params.id)
      .then(setResource)
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load resource.');
      });
  }, [params?.id]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleShare = async () => {
    if (navigator.share && resource) {
      try {
        await navigator.share({
          title: resource.title,
          text: resource.description,
          url: window.location.href,
        });
      } catch {
        // User cancelled
      }
    } else {
      handleCopyLink();
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Explore
        </Link>
        <div className="mt-4">
          <ErrorMessage message={error} />
        </div>
      </div>
    );
  }

  if (!resource) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <LoadingSkeleton count={1} />
      </div>
    );
  }

  const isPreviewable = ['GEOJSON', 'KML', 'KMZ', 'WMS', 'WMTS'].includes(resource.file_format);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Explore', href: '/explore' },
            { label: resource.title },
          ]}
        />
      </div>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{resource.file_format}</StatusBadge>
          <StatusBadge variant="teal">{resource.category.replace('_', ' ')}</StatusBadge>
          <StatusBadge variant={resource.verification_status === 'verified' ? 'success' : 'warning'}>
            {resource.verification_status}
          </StatusBadge>
          <StatusBadge variant="neutral">
            {resource.download_origin === 'official_hosted' ? 'Official Hosted' : 'External Official Source'}
          </StatusBadge>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-navy sm:text-3xl">{resource.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">{resource.description}</p>

        <dl className="mt-6 grid gap-4 border-t border-surface-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Government Department / Agency</dt>
            <dd className="mt-1 font-medium text-navy">{resource.source_agency}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Licence</dt>
            <dd className="mt-1 text-ink">{resource.licence}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">State / Region</dt>
            <dd className="mt-1 text-ink">{resource.state_or_region || 'India'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Coordinate Reference System</dt>
            <dd className="mt-1 font-mono text-ink">{resource.crs || 'Not specified'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Last Updated</dt>
            <dd className="mt-1 text-ink">
              {new Date(resource.updated_at).toLocaleDateString('en-IN')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Preview Availability</dt>
            <dd className="mt-1 text-ink">
              {isPreviewable ? 'Supported in India GIS Explorer' : 'Metadata & official source link'}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-surface-border pt-5">
          {isPreviewable ? (
            <Link
              href="/india-gis-explorer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-sm font-medium text-white hover:bg-teal-dark"
            >
              <Eye className="h-4 w-4" /> Preview Resource
            </Link>
          ) : null}

          {resource.download_url ? (
            <a
              href={resource.download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              <Download className="h-4 w-4" /> Download
            </a>
          ) : null}

          <a
            href={resource.original_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-4 py-2 text-sm font-medium text-navy hover:border-teal"
          >
            Visit Official Source <ExternalLink className="h-4 w-4" />
          </a>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-ink-muted hover:text-navy"
          >
            {copied ? <Check className="h-4 w-4 text-teal" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-ink-muted hover:text-navy"
          >
            <Share2 className="h-4 w-4" /> Share
          </button>
        </div>
      </Card>
    </div>
  );
}
