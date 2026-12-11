'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ApiConfigRecord, CatalogueResource, GovSourceRecord, MapServiceRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function GovernmentSourceDetailPage() {
  const params = useParams<{ source_id: string }>();
  const sourceId = params.source_id;

  const [source, setSource] = useState<GovSourceRecord | null>(null);
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [mapServices, setMapServices] = useState<MapServiceRecord[]>([]);
  const [apis, setApis] = useState<ApiConfigRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [src, resList, svcList, apiList] = await Promise.all([
        apiClient.governmentDirectory.getSource(sourceId),
        apiClient.governmentDirectory.getSourceResources(sourceId),
        apiClient.governmentDirectory.listMapServices(sourceId),
        apiClient.governmentDirectory.listApis(sourceId),
      ]);
      setSource(src);
      setResources(resList);
      setMapServices(svcList);
      setApis(apiList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load government source details.');
    } finally {
      setLoading(false);
    }
  }, [sourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-ink-muted">Loading government source...</div>;
  }
  if (!source) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8">
        <ErrorMessage message={error || 'Government source not found or not published.'} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Government Sources', href: '/government-sources' },
            { label: source.source_name },
          ]}
        />
      </div>

      <Card className="mb-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-navy">{source.source_name}</h1>
              <StatusBadge variant="success">
                <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Verified Official Source
              </StatusBadge>
            </div>
            <p className="mt-1 text-sm font-medium text-teal">{source.department_name}</p>
            {source.description && <p className="mt-2 max-w-3xl text-xs text-ink-muted">{source.description}</p>}
          </div>
          <a
            href={source.official_website}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-xs font-medium text-white hover:bg-navy/90"
          >
            Visit Official Website <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <dl className="mt-5 grid gap-4 border-t border-surface-border pt-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-ink-muted">Government Level & Coverage</dt>
            <dd className="font-medium text-navy">
              {source.government_level.toUpperCase()} · {source.geographic_coverage}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Access Method</dt>
            <dd className="font-medium text-navy">{source.access_method.replace(/_/g, ' ')}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Last Verified</dt>
            <dd className="font-mono text-navy">{source.last_verified_at?.slice(0, 10) || 'Verified'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Licence</dt>
            <dd className="text-navy">{source.licence || 'Licence information not verified'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Attribution</dt>
            <dd className="text-navy">{source.attribution || source.department_name}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Available Formats</dt>
            <dd className="text-navy">{source.available_formats.join(', ') || 'See individual resources'}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Published Resources ({resources.length})</h2>
          {resources.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">No published catalogue resources linked to this source yet.</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {resources.map((r) => (
                <Link
                  key={r.id}
                  href={`/resource/${r.id}`}
                  className="block rounded border border-surface-border p-3 text-xs hover:border-teal"
                >
                  <p className="font-semibold text-navy">{r.title}</p>
                  <p className="mt-1 text-ink-muted">
                    {r.category} · {r.file_format} · {r.licence}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-semibold text-navy">Verified Map Services & Approved APIs</h2>
          {mapServices.length === 0 && apis.length === 0 ? (
            <p className="mt-2 text-xs text-ink-muted">No public OGC map services or APIs registered for this source.</p>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs">
              {mapServices.map((svc) => (
                <div key={svc.service_id} className="rounded border border-surface-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy">{svc.service_name}</span>
                    <StatusBadge variant="teal">{svc.service_type}</StatusBadge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-ink-muted">{svc.layer_identifier}</p>
                </div>
              ))}
              {apis.map((api) => (
                <div key={api.api_id} className="rounded border border-surface-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy">{api.api_name}</span>
                    <StatusBadge variant="navy">{api.http_method} · {api.response_format.toUpperCase()}</StatusBadge>
                  </div>
                  <a
                    href={api.documentation_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-teal hover:underline"
                  >
                    Official API Documentation <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
