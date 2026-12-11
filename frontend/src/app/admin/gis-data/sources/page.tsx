'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { GovernmentSource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminGisDataSourcesPage() {
  const [sources, setSources] = useState<GovernmentSource[]>([]);

  useEffect(() => {
    apiClient.listSources(false).then(setSources).catch(() => setSources([]));
  }, []);

  return (
    <div className="space-y-4">
      <Link href="/admin/gis-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to GIS Data
      </Link>
      <div className="grid gap-4 sm:grid-cols-2">
        {sources.map((src) => (
          <Card key={src.id} className="p-5">
            <div className="flex items-center justify-between">
              <StatusBadge variant="navy">{src.short_code}</StatusBadge>
              <a href={src.portal_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-teal-dark hover:underline">
                Portal <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <h3 className="mt-2.5 text-base font-semibold text-navy">{src.name}</h3>
            <p className="mt-1 text-xs text-ink-muted">{src.department}</p>
            <p className="mt-2 text-[11px] text-ink">Licence: {src.licence_default}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
