'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { GovernmentSource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminToposheetSourcesPage() {
  const [sources, setSources] = useState<GovernmentSource[]>([]);

  useEffect(() => {
    apiClient
      .listSources(false)
      .then((list) => setSources(list.filter((s) => s.short_code === 'SOI' || s.connector_key === 'survey_of_india')))
      .catch(() => setSources([]));
  }, []);

  return (
    <div className="space-y-4">
      <Link href="/admin/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Toposheets
      </Link>
      {sources.map((src) => (
        <Card key={src.id} className="p-6">
          <div className="flex items-center justify-between">
            <StatusBadge variant="navy">{src.short_code}</StatusBadge>
            <a href={src.portal_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-teal-dark hover:underline">
              Official Website <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <h2 className="mt-3 text-lg font-bold text-navy">{src.name}</h2>
          <p className="mt-1 text-xs text-ink-muted">{src.department}</p>
          <p className="mt-3 text-xs text-ink"><strong>Licence / Terms:</strong> {src.licence_default}</p>
          {src.access_policy_notes ? (
            <p className="mt-1 text-xs text-ink-muted">{src.access_policy_notes}</p>
          ) : null}
        </Card>
      ))}
    </div>
  );
}
