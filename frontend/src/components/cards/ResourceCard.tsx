import React from 'react';
import Link from 'next/link';
import { Calendar, Download, ExternalLink, Eye, MapPin } from 'lucide-react';
import type { CatalogueResource } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export function ResourceCard({ resource }: { resource: CatalogueResource }) {
  const updatedLabel = resource.updated_at
    ? new Date(resource.updated_at).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'N/A';

  return (
    <Card className="flex flex-col justify-between p-5 transition-colors hover:border-teal/60">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <StatusBadge variant="navy">{resource.file_format}</StatusBadge>
            <StatusBadge variant="teal">{resource.category.replace('_', ' ')}</StatusBadge>
          </div>
          <StatusBadge
            variant={
              resource.verification_status === 'verified'
                ? 'success'
                : resource.verification_status === 'unreachable'
                ? 'danger'
                : 'warning'
            }
          >
            {resource.verification_status}
          </StatusBadge>
        </div>

        <Link href={`/resource/${resource.id}`} className="mt-3 block">
          <h3 className="text-base font-semibold text-navy hover:text-teal-dark">
            {resource.title}
          </h3>
        </Link>

        <p className="mt-1.5 line-clamp-2 text-sm text-ink-muted">{resource.description}</p>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-teal" />
            {resource.state_or_region || 'India'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5 text-ink-muted" />
            {updatedLabel}
          </span>
        </div>
      </div>

      <div className="mt-4 border-t border-surface-border pt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-navy">{resource.source_agency}</span>
          <span className="truncate pl-2 text-ink-muted" title={resource.licence}>
            {resource.licence}
          </span>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Link
            href={`/resource/${resource.id}`}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal hover:text-teal-dark"
          >
            <Eye className="h-3.5 w-3.5" />
            View Details
          </Link>

          {resource.download_url ? (
            <a
              href={resource.download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
          ) : (
            <a
              href={resource.original_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
            >
              Official Source
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
