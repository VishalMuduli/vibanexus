'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { MapGalleryRecord, MapLayoutConfig } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminMapLayoutComposerPage() {
  const [maps, setMaps] = useState<MapGalleryRecord[]>([]);
  const [selectedMapId, setSelectedMapId] = useState('');
  const [layout, setLayout] = useState<MapLayoutConfig>({
    page_size: 'A4',
    orientation: 'landscape',
    title: 'ViBa Nexus Thematic Map',
    subtitle: 'Public Geospatial Reference',
    show_legend: true,
    show_scale_bar: true,
    show_north_arrow: true,
    show_coordinate_grid: true,
    show_attribution: true,
    notes: '',
    layout_version: '1.0',
  });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    apiClient.admin.maps.list().then((res) => setMaps(res.items)).catch(() => setMaps([]));
  }, []);

  const handleSaveLayout = async () => {
    if (!selectedMapId) return;
    setStatusMsg(null);
    await apiClient.admin.maps.saveLayout(selectedMapId, layout);
    setStatusMsg('Layout configuration saved to map record.');
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/map-gallery" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Map Gallery
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-semibold text-navy">GIS Map Layout Composer</h2>
          <div>
            <label className="block text-xs font-medium text-ink-muted">Target Map Record</label>
            <select
              value={selectedMapId}
              onChange={(e) => setSelectedMapId(e.target.value)}
              className="mt-1 w-full rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">Select a registered map...</option>
              {maps.map((m) => <option key={m.map_id} value={m.map_id}>{m.title}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={layout.page_size}
              onChange={(e) => setLayout({ ...layout, page_size: e.target.value as MapLayoutConfig['page_size'] })}
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              {(['A4', 'A3', 'A2', 'A1', 'A0', 'Custom'] as const).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={layout.orientation}
              onChange={(e) => setLayout({ ...layout, orientation: e.target.value as 'portrait' | 'landscape' })}
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </div>
          <input
            value={layout.title || ''}
            onChange={(e) => setLayout({ ...layout, title: e.target.value })}
            placeholder="Map Title"
            className="w-full rounded-md border border-surface-border px-2.5 py-2 text-xs"
          />
          <input
            value={layout.subtitle || ''}
            onChange={(e) => setLayout({ ...layout, subtitle: e.target.value })}
            placeholder="Subtitle"
            className="w-full rounded-md border border-surface-border px-2.5 py-2 text-xs"
          />
          <div className="space-y-1.5 text-xs text-ink">
            {[
              ['show_north_arrow', 'North Arrow'],
              ['show_scale_bar', 'Scale Bar'],
              ['show_legend', 'Legend'],
              ['show_coordinate_grid', 'Coordinate Grid'],
              ['show_attribution', 'Source Attribution'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(layout[key as keyof MapLayoutConfig])}
                  onChange={(e) => setLayout({ ...layout, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <Button size="sm" disabled={!selectedMapId} onClick={handleSaveLayout} className="w-full">
            Save Layout Configuration
          </Button>
          {statusMsg ? <p className="text-xs text-emerald-700">{statusMsg}</p> : null}
        </Card>

        {/* Live Neatline Layout Preview */}
        <Card className="p-6 lg:col-span-2">
          <div
            className={`mx-auto flex flex-col justify-between rounded border-2 border-navy bg-white p-5 ${
              layout.orientation === 'portrait' ? 'max-w-md aspect-[3/4]' : 'w-full aspect-[4/3]'
            }`}
          >
            <div className="flex items-start justify-between border-b border-surface-border pb-3">
              <div>
                <p className="text-base font-bold text-navy">{layout.title || 'Map Title'}</p>
                <p className="text-xs text-ink-muted">{layout.subtitle || 'Subtitle'}</p>
              </div>
              {layout.show_north_arrow ? (
                <div className="flex flex-col items-center text-navy">
                  <Compass className="h-5 w-5 text-teal" />
                  <span className="text-[10px] font-bold">N</span>
                </div>
              ) : null}
            </div>

            <div className="my-3 flex flex-1 items-center justify-center rounded border border-dashed border-surface-border bg-surface-muted text-xs text-ink-muted">
              {layout.show_coordinate_grid ? 'Main Map Frame (Coordinate Grid Enabled)' : 'Main Map Frame'}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface-border pt-2 text-[11px] text-ink-muted">
              <span>{layout.page_size} • {layout.orientation}</span>
              {layout.show_scale_bar ? <span className="font-mono">0 ─── 10 ─── 20 km</span> : null}
              {layout.show_legend ? <span>Legend Included</span> : null}
              {layout.show_attribution ? <span>Attribution: Official Government Source</span> : null}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
