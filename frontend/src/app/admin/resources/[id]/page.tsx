'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Edit, Globe } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminResourceDetailPage() {
  const params = useParams<{ id: string }>();
  const [resource, setResource] = useState<CatalogueResource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin
      .getResource(params.id)
      .then(setResource)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load resource.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleManualVerify = async () => {
    if (!resource) return;
    setActionMsg(null);
    const updated = await apiClient.admin.manualVerifyResource(resource.id, {
      status: 'verified',
      notes: 'Verified by administrator.',
    });
    setResource(updated);
    setActionMsg('Resource marked as verified.');
  };

  const handlePublish = async () => {
    if (!resource) return;
    setActionMsg(null);
    const updated = await apiClient.admin.publishResource(resource.id);
    setResource(updated);
    setActionMsg('Resource published to public catalogue.');
  };

  const handleUnpublish = async () => {
    if (!resource) return;
    setActionMsg(null);
    const updated = await apiClient.admin.unpublishResource(resource.id);
    setResource(updated);
    setActionMsg('Resource moved back to draft.');
  };

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!resource) return <Card className="h-48 animate-pulse bg-surface-muted"><span className="sr-only">Loading</span></Card>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/resources" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Resources
        </Link>
        <Link
          href={`/admin/resources/${resource.id}/edit`}
          className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal"
        >
          <Edit className="h-3.5 w-3.5" /> Edit Metadata
        </Link>
      </div>

      {actionMsg ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          {actionMsg}
        </div>
      ) : null}

      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{resource.file_format}</StatusBadge>
          <StatusBadge variant={resource.verification_status === 'verified' ? 'success' : 'warning'}>
            {resource.verification_status}
          </StatusBadge>
          <StatusBadge variant={resource.resource_status === 'published' ? 'teal' : 'neutral'}>
            {resource.resource_status}
          </StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{resource.title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{resource.description}</p>

        <div className="mt-6 flex flex-wrap gap-3 border-t border-surface-border pt-4">
          {resource.verification_status !== 'verified' ? (
            <Button variant="secondary" size="sm" onClick={handleManualVerify}>
              <CheckCircle2 className="h-4 w-4" /> Verify Resource
            </Button>
          ) : null}

          {resource.verification_status === 'verified' && resource.resource_status !== 'published' ? (
            <Button size="sm" onClick={handlePublish}>
              <Globe className="h-4 w-4" /> Publish to Public Catalogue
            </Button>
          ) : null}

          {resource.resource_status === 'published' ? (
            <Button variant="outline" size="sm" onClick={handleUnpublish}>
              Unpublish to Draft
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
