'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Bookmark, Check, Copy, Eye, History, Share2 } from 'lucide-react';
import { apiClient, ApiClientError, type ResourceSeoRecordItem } from '@/lib/api-client';
import { ResourceDownloadSection } from '@/components/downloads/ResourceDownloadSection';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { useAuth } from '@/context/AuthContext';
import type { CatalogueResource, ResourceUpdateRecord } from '@/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Card } from '@/components/ui/Card';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function ResourceDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const [resource, setResource] = useState<CatalogueResource | null>(null);
  const [updates, setUpdates] = useState<ResourceUpdateRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [publishedVer, setPublishedVer] = useState<{
    current_version: string;
    published_at: string;
    version_description?: string | null;
  } | null>(null);
  const [relatedResources, setRelatedResources] = useState<
    Array<CatalogueResource & { relation_reasons?: string[] }>
  >([]);
  const [seoRecord, setSeoRecord] = useState<ResourceSeoRecordItem | null>(null);

  useEffect(() => {
    if (!params?.id) return;
    apiClient.resourceUpdates
      .getPublicPublishedVersion(params.id)
      .then(setPublishedVer)
      .catch(() => setPublishedVer(null));
    apiClient.publicDiscovery
      .getRelated(params.id)
      .then(setRelatedResources)
      .catch(() => setRelatedResources([]));
    apiClient.publicDiscovery
      .getResourceSeo(params.id)
      .then(setSeoRecord)
      .catch(() => setSeoRecord(null));
    apiClient
      .getResource(params.id)
      .then((res) => {
        setResource(res);
        apiClient.getResourceUpdates(res.id).then(setUpdates).catch(() => setUpdates([]));
      })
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

  const handleSave = async () => {
    if (!resource || !user) return;
    try {
      await apiClient.users.saveResource(resource.id);
      setSaved(true);
    } catch {
      // Ignore save error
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

  const isPreviewable =
    resource.preview_available || ['GEOJSON', 'KML', 'KMZ', 'WMS', 'WMTS'].includes(resource.file_format);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Explore', href: '/explore' },
          { label: resource.title },
        ]}
      />

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{resource.file_format}</StatusBadge>
          <StatusBadge variant="teal">{resource.category.replace('_', ' ')}</StatusBadge>
          <StatusBadge variant={resource.verification_status === 'verified' ? 'success' : 'warning'}>
            {resource.verification_status}
          </StatusBadge>
          <StatusBadge variant="neutral">
            {resource.download_origin === 'official_hosted' ? 'Hosted by ViBa Nexus' : 'External Official Source'}
          </StatusBadge>
        </div>

        <h1 className="mt-4 text-2xl font-bold text-navy sm:text-3xl">{resource.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">{resource.description}</p>

        <dl className="mt-6 grid gap-4 border-t border-surface-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Publisher</dt>
            <dd className="mt-1 font-medium text-navy">{resource.source_agency || 'ViBa Nexus'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Licence</dt>
            <dd className="mt-1 text-ink">{resource.licence || 'Licence information not verified.'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Location / Coverage</dt>
            <dd className="mt-1 text-ink">
              {[resource.district, resource.state, resource.geographic_coverage || 'India']
                .filter(Boolean)
                .join(', ')}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">File Size & Formats</dt>
            <dd className="mt-1 text-ink">
              {(resource.available_formats?.length ? resource.available_formats : [resource.file_format]).join(', ')}
              {resource.file_size ? ` (${resource.file_size})` : ''}
            </dd>
          </div>
          {resource.crs || resource.epsg_code ? (
            <div>
              <dt className="text-xs font-medium uppercase text-ink-muted">CRS / EPSG</dt>
              <dd className="mt-1 font-mono text-ink">
                {[resource.crs, resource.epsg_code].filter(Boolean).join(' / ')}
              </dd>
            </div>
          ) : null}
          {resource.map_sheet_number || resource.map_scale ? (
            <div>
              <dt className="text-xs font-medium uppercase text-ink-muted">Toposheet Metadata</dt>
              <dd className="mt-1 text-ink">
                {[resource.map_sheet_number, resource.map_scale].filter(Boolean).join(' • ')}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Publication & Version</dt>
            <dd className="mt-1 text-ink">
              {resource.publication_date || 'N/A'} (v{publishedVer?.current_version || resource.version || '1.0'})
            </dd>
            {publishedVer?.version_description ? (
              <p className="mt-1 text-xs text-ink-muted">{publishedVer.version_description}</p>
            ) : null}
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Last Catalogue Update</dt>
            <dd className="mt-1 text-ink">
              {new Date(resource.updated_at).toLocaleDateString('en-IN')}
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

          {user ? (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-navy hover:border-teal"
            >
              <Bookmark className="h-4 w-4 text-teal" />
              {saved ? 'Saved' : 'Save Resource'}
            </button>
          ) : null}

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

      <ResourceDownloadSection resourceId={resource.id} />

      {updates.length > 0 ? (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <History className="h-4 w-4 text-teal" /> Update History
          </h2>
          <div className="mt-4 divide-y divide-surface-border text-sm">
            {updates.map((upd) => (
              <div key={upd.update_id} className="py-3">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="font-medium text-navy">
                    v{upd.previous_version} &rarr; v{upd.current_version}
                  </span>
                  <span>{new Date(upd.updated_at).toLocaleString('en-IN')}</span>
                </div>
                <p className="mt-1 text-xs text-ink">{upd.update_description}</p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {relatedResources.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-navy">Related Resources</h2>
            <Link href="/explore" className="text-xs font-medium text-teal hover:underline">
              Explore all resources
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {relatedResources.map((rel) => (
              <div key={rel.id} className="flex flex-col gap-1.5">
                <ResourceCard resource={rel} />
                {rel.relation_reasons && rel.relation_reasons.length > 0 ? (
                  <div className="flex flex-wrap gap-1 px-1">
                    {rel.relation_reasons.map((reason) => (
                      <span
                        key={reason}
                        className="rounded-full bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#64748B] ring-1 ring-[#E2E8F0]"
                      >
                        {reason}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: seoRecord?.seo_title || resource.title,
            description: seoRecord?.meta_description || resource.description || '',
            url: seoRecord?.canonical_url || `https://vibanexus.vercel.app/resource/${resource.id}`,
            keywords: [
              resource.category,
              ...(resource.tags || []),
              ...(seoRecord?.secondary_keywords || []),
            ].filter(Boolean),
            spatialCoverage: resource.state
              ? {
                  '@type': 'Place',
                  name: [resource.district, resource.state, 'India'].filter(Boolean).join(', '),
                }
              : undefined,
            version: publishedVer?.current_version || undefined,
            dateModified: publishedVer?.published_at || resource.updated_at || undefined,
            distribution: resource.file_format
              ? [
                  {
                    '@type': 'DataDownload',
                    encodingFormat: resource.file_format,
                  },
                ]
              : undefined,
          }),
        }}
      />
    </div>
  );
}
