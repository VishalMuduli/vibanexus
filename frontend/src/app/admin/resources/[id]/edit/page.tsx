'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { ResourceForm } from '@/components/admin/ResourceForm';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function EditResourcePage() {
  const params = useParams<{ id: string }>();
  const [resource, setResource] = useState<CatalogueResource | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.id) return;
    apiClient.admin
      .getResource(params.id)
      .then(setResource)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load resource.'));
  }, [params?.id]);

  if (error) return <ErrorMessage message={error} />;
  if (!resource) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <Link
        href={`/admin/resources/${resource.id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Resource Detail
      </Link>
      <h2 className="text-xl font-bold text-navy">Edit Resource Metadata</h2>
      <ResourceForm mode="edit" initialData={resource} />
    </div>
  );
}
