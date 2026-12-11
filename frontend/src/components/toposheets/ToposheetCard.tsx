'use client';

import React from 'react';
import Link from 'next/link';
import { Download, ExternalLink, Eye, MapPin } from 'lucide-react';
import type { ToposheetRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

export function ToposheetCard({
  sheet,
  onViewFootprint,
}: {
  sheet: ToposheetRecord;
  onViewFootprint?: (sheet: ToposheetRecord) => void;
}) {
  const canDownload =
    ['official_download', 'authorized_hosted'].includes(sheet.access_type) &&
    Boolean(sheet.authorized_download_url);

  return (
    <Card className="flex flex-col justify-between p-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge variant="navy">{sheet.sheet_number}</StatusBadge>
          <div className="flex items-center gap-1.5">
            {sheet.scale ? <StatusBadge variant="teal">{sheet.scale}</StatusBadge> : null}
            <StatusBadge variant={sheet.availability_status === 'available' ? 'success' : 'neutral'}>
              {sheet.availability_status}
            </StatusBadge>
          </div>
        </div>

        <Link href={`/toposheets/${sheet.sheet_id}`} className="mt-3 block">
          <h3 className="text-base font-semibold text-navy hover:text-teal-dark">
            {sheet.sheet_name || `Toposheet ${sheet.sheet_number}`}
          </h3>
        </Link>

        <dl className="mt-2.5 space-y-1 text-xs text-ink-muted">
          <div className="flex justify-between">
            <dt>Series:</dt>
            <dd className="font-medium text-ink">{sheet.map_series || 'Not available'}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Edition / Year:</dt>
            <dd className="text-ink">
              {[sheet.edition, sheet.publication_year].filter(Boolean).join(' • ') || 'Not available'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Location:</dt>
            <dd className="inline-flex items-center gap-1 text-ink">
              <MapPin className="h-3 w-3 text-teal" />
              {[sheet.district, sheet.state].filter(Boolean).join(', ') || 'Not available'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>Formats:</dt>
            <dd className="font-mono text-ink">
              {sheet.available_formats.length ? sheet.available_formats.join(', ') : 'Not available'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-4 border-t border-surface-border pt-3">
        <p className="truncate text-[11px] text-ink-muted" title={sheet.licence}>
          {sheet.organization} • {sheet.licence}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={`/toposheets/${sheet.sheet_id}`}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
          >
            <Eye className="h-3.5 w-3.5" /> Details
          </Link>
          {onViewFootprint && (sheet.footprint_geojson || sheet.bounding_box) ? (
            <button
              type="button"
              onClick={() => onViewFootprint(sheet)}
              className="rounded-md border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
            >
              Footprint
            </button>
          ) : null}
          {canDownload && sheet.authorized_download_url ? (
            <a
              href={sheet.authorized_download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-teal px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>
          ) : (
            <a
              href={sheet.official_source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
            >
              Source <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </Card>
  );
}
