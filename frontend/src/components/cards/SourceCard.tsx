import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { GovernmentSource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export function SourceCard({ source }: { source: GovernmentSource }) {
  return (
    <Card className="flex flex-col justify-between p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <StatusBadge variant="navy">{source.short_code}</StatusBadge>
          {source.last_synced_at ? (
            <StatusBadge variant="success">Synced</StatusBadge>
          ) : (
            <StatusBadge variant="neutral">Official Registry</StatusBadge>
          )}
        </div>
        <h3 className="mt-3 text-base font-semibold text-navy">{source.name}</h3>
        <p className="mt-1 text-xs text-ink-muted">{source.department}</p>
      </div>

      <div className="mt-4 border-t border-surface-border pt-3">
        <p className="truncate text-[11px] text-ink-muted" title={source.licence_default}>
          Licence: {source.licence_default}
        </p>
        <a
          href={source.portal_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-dark hover:underline"
        >
          Visit Official Portal <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </Card>
  );
}
