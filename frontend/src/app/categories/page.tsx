'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FolderTree } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';

export default function PublicCategoriesPage() {
  const [categories, setCategories] = useState<Array<{ slug: string; name: string; resource_count: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.publicDiscovery
      .listCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold text-navy">Resource Categories</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Browse published GIS and geospatial resource categories currently available in ViBa Nexus.
      </p>

      <div className="mt-8">
        {loading ? (
          <LoadingSkeleton count={3} />
        ) : categories.length === 0 ? (
          <EmptyState
            title="No published categories available yet"
            description="Categories appear automatically once verified resources are published."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((cat) => (
              <Link key={cat.slug} href={`/categories/${cat.slug}`}>
                <Card className="p-5 transition hover:border-teal">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-semibold text-navy">
                      <FolderTree className="h-4 w-4 text-teal" /> {cat.name}
                    </span>
                    <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-navy">
                      {cat.resource_count}
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
