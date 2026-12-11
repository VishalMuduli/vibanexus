'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, type SavedResourceItem } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';

function SavedResourcesContent() {
  const [items, setItems] = useState<SavedResourceItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.users
      .listSavedResources()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Profile', href: '/profile' },
            { label: 'Saved Resources' },
          ]}
        />
      </div>
      <h1>Saved Resources</h1>
      <p className="mt-1 text-sm text-ink-muted">Geospatial datasets and maps you have bookmarked.</p>

      <div className="mt-6">
        {loading ? (
          <div className="h-32 animate-pulse rounded-lg border border-surface-border bg-surface-muted" />
        ) : items.length === 0 ? (
          <EmptyState
            title="No saved resources yet"
            description="Bookmark datasets from the Resource Catalogue to access them quickly here."
            action={
              <Link
                href="/explore"
                className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white"
              >
                Explore Resources
              </Link>
            }
          />
        ) : (
          <Card className="divide-y divide-surface-border">
            {items.map((item) => (
              <div key={item.saved_id} className="flex items-center justify-between p-4 text-sm">
                <Link href={`/resource/${item.resource_id}`} className="font-medium text-navy hover:text-teal-dark">
                  Resource {item.resource_id}
                </Link>
                <span className="text-xs text-ink-muted">
                  Saved {new Date(item.created_at).toLocaleDateString('en-IN')}
                </span>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}

export default function SavedResourcesPage() {
  return (
    <RequireAuth>
      <SavedResourcesContent />
    </RequireAuth>
  );
}
