'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { CatalogueResource } from '@/types';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';

export default function CategoryDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || '';
  const [data, setData] = useState<{ name: string; resource_count: number; formats: string[]; resources: CatalogueResource[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    apiClient.publicDiscovery
      .getCategory(slug)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link href="/categories" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> All Categories
      </Link>

      {loading ? (
        <div className="mt-6"><LoadingSkeleton count={3} /></div>
      ) : !data ? (
        <div className="mt-6">
          <EmptyState title="Category has no published resources" description="This category does not currently contain any published resources." />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-navy">{data.name}</h1>
            <p className="mt-1 text-sm text-ink-muted">
              {data.resource_count} published resource(s) · Formats: {data.formats.join(', ') || 'Various'}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.resources.map((res) => (
              <ResourceCard key={res.id} resource={res} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
