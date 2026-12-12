'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileCode2 } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';

export default function PublicFormatsPage() {
  const [formats, setFormats] = useState<Array<{ slug: string; name: string; resource_count: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.publicDiscovery
      .listFormats()
      .then(setFormats)
      .catch(() => setFormats([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-bold text-navy">File Formats</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Explore published GIS, raster, vector, and document datasets grouped by file format.
      </p>

      <div className="mt-8">
        {loading ? (
          <LoadingSkeleton count={3} />
        ) : formats.length === 0 ? (
          <EmptyState
            title="No published formats available yet"
            description="Supported formats appear automatically as verified resources are published."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {formats.map((fmt) => (
              <Link key={fmt.slug} href={`/formats/${fmt.slug}`}>
                <Card className="p-5 transition hover:border-teal">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-semibold text-navy">
                      <FileCode2 className="h-4 w-4 text-teal" /> {fmt.name}
                    </span>
                    <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold text-navy">
                      {fmt.resource_count}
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
