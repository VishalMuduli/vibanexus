'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type L from 'leaflet';
import {
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Palette,
  RotateCcw,
} from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, MapPreviewBundle, MapPreviewStyle } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface InteractiveMapPreviewProps {
  resourceId: string;
  backHref?: string;
  backLabel?: string;
}

export function InteractiveMapPreview({
  resourceId,
  backHref,
  backLabel = 'Resource Details',
}: InteractiveMapPreviewProps) {
  const [bundle, setBundle] = useState<MapPreviewBundle | null>(null);
  const [resource, setResource] = useState<CatalogueResource | null>(null);
  const [style, setStyle] = useState<MapPreviewStyle>({
    fill_color: '#0F9D92',
    outline_color: '#173B65',
    outline_width: 2,
    point_radius: 6,
    opacity: 0.25,
  });
  const [layerVisible, setLayerVisible] = useState(true);
  const [selectedFeatureProps, setSelectedFeatureProps] = useState<Record<string, unknown> | null>(null);
  const [cursorCoords, setCursorCoords] = useState({ lat: 22.5, lon: 79.0 });
  const [jumpLat, setJumpLat] = useState('');
  const [jumpLon, setJumpLon] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, r] = await Promise.all([
        apiClient.mapPreview.getBundle(resourceId),
        apiClient.getResource(resourceId),
      ]);
      setBundle(b);
      setResource(r);
      setStyle(b.metadata.default_style);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load map preview.');
    } finally {
      setLoading(false);
    }
  }, [resourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Initialize Leaflet map
  useEffect(() => {
    let mounted = true;
    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import('leaflet')).default;
      if (!mounted || !containerRef.current) return;

      const map = leaflet.map(containerRef.current, {
        center: [22.5, 79.0],
        zoom: 5,
        minZoom: 3,
      });

      const osm = leaflet.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      });
      const topo = leaflet.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenTopoMap (CC-BY-SA)',
      });
      osm.addTo(map);
      leaflet.control.layers({ OpenStreetMap: osm, OpenTopoMap: topo }).addTo(map);

      map.on('mousemove', (e: L.LeafletMouseEvent) => {
        setCursorCoords({
          lat: Number(e.latlng.lat.toFixed(4)),
          lon: Number(e.latlng.lng.toFixed(4)),
        });
      });

      mapRef.current = map;
    }

    if (bundle?.metadata.preview_available) {
      void initMap();
    }

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [bundle?.metadata.preview_available]);

  // Sync GeoJSON layer and style
  useEffect(() => {
    async function syncLayer() {
      const map = mapRef.current;
      if (!map || !bundle?.geojson) return;
      const leaflet = (await import('leaflet')).default;

      if (geoLayerRef.current) {
        map.removeLayer(geoLayerRef.current);
        geoLayerRef.current = null;
      }

      if (!layerVisible) return;

      const layer = leaflet.geoJSON(bundle.geojson as unknown as GeoJSON.GeoJsonObject, {
        style: () => ({
          color: style.outline_color,
          weight: style.outline_width,
          fillColor: style.fill_color,
          fillOpacity: style.opacity,
        }),
        onEachFeature: (feature, fLayer) => {
          fLayer.on('click', () => {
            setSelectedFeatureProps((feature.properties as Record<string, unknown>) || {});
          });
        },
      });
      layer.addTo(map);
      geoLayerRef.current = layer;

      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [24, 24] });
      }
    }
    void syncLayer();
  }, [bundle?.geojson, layerVisible, style]);

  const handleFitExtent = () => {
    if (mapRef.current && geoLayerRef.current) {
      const bounds = geoLayerRef.current.getBounds();
      if (bounds.isValid()) {
        mapRef.current.fitBounds(bounds, { padding: [24, 24] });
      }
    }
  };

  const handleJumpCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(jumpLat);
    const lon = Number(jumpLon);
    if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setError('Invalid coordinates. Latitude must be [-90, 90] and Longitude [-180, 180].');
      return;
    }
    mapRef.current?.setView([lat, lon], 10);
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-ink-muted">Loading interactive map preview...</div>;
  }

  if (!bundle) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8">
        <ErrorMessage message={error || 'Map preview is unavailable for this resource.'} onRetry={load} />
      </div>
    );
  }

  const meta = bundle.metadata;
  const resolvedBackHref = backHref || `/resource/${resourceId}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: backLabel, href: resolvedBackHref },
            { label: 'Interactive Map Preview' },
          ]}
        />
      </div>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-navy">{meta.title}</h1>
            <StatusBadge variant="teal">{meta.file_format}</StatusBadge>
            <StatusBadge variant={meta.preview_available ? 'success' : 'neutral'}>
              {meta.preview_available ? 'Preview Ready' : 'Preview Unavailable'}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Source: {meta.source_name} · CRS: {meta.source_crs || 'Not specified'} · Licence: {meta.licence}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {resource?.download_url && (
            <a
              href={resource.download_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-3 py-2 text-xs font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-3.5 w-3.5" /> Download Original ({meta.file_format})
            </a>
          )}
          <Link
            href={resolvedBackHref}
            className="inline-flex items-center gap-1.5 rounded-md border border-surface-border px-3 py-2 text-xs font-medium text-navy hover:border-teal"
          >
            Resource Details
          </Link>
          {resource?.original_url && (
            <a
              href={resource.original_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-surface-border px-3 py-2 text-xs font-medium text-navy hover:border-teal"
            >
              Official Source <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorMessage message={error} />
        </div>
      )}

      {!meta.preview_available ? (
        <EmptyState
          title="Interactive Map Preview Not Available"
          description={meta.message}
        />
      ) : (
        <div className={`grid gap-6 ${isFullscreen ? 'grid-cols-1' : 'lg:grid-cols-4'}`}>
          {/* Left Controls */}
          {!isFullscreen && (
            <div className="space-y-4 lg:col-span-1">
              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Layers className="h-4 w-4 text-teal" /> Layer & Extent
                </h2>
                <button
                  type="button"
                  onClick={() => setLayerVisible((v) => !v)}
                  className="mt-3 flex w-full items-center justify-between rounded border border-surface-border px-2.5 py-1.5 text-navy hover:border-teal"
                >
                  <span>{meta.title}</span>
                  {layerVisible ? <Eye className="h-3.5 w-3.5 text-teal" /> : <EyeOff className="h-3.5 w-3.5 text-ink-muted" />}
                </button>
                <div className="mt-2.5 flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={handleFitExtent}>
                    <RotateCcw className="mr-1 h-3 w-3" /> Fit Extent
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setIsFullscreen(true)}>
                    <Maximize2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Palette className="h-4 w-4 text-teal" /> Temporary Styling
                </h2>
                <div className="mt-3 space-y-2.5">
                  <label className="flex items-center justify-between">
                    <span className="text-ink-muted">Fill Color</span>
                    <input
                      type="color"
                      value={style.fill_color}
                      onChange={(e) => setStyle((s) => ({ ...s, fill_color: e.target.value }))}
                    />
                  </label>
                  <label className="flex items-center justify-between">
                    <span className="text-ink-muted">Outline Color</span>
                    <input
                      type="color"
                      value={style.outline_color}
                      onChange={(e) => setStyle((s) => ({ ...s, outline_color: e.target.value }))}
                    />
                  </label>
                  <label className="block">
                    <span className="text-ink-muted">Fill Opacity ({style.opacity})</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={style.opacity}
                      onChange={(e) => setStyle((s) => ({ ...s, opacity: Number(e.target.value) }))}
                      className="mt-1 w-full"
                    />
                  </label>
                </div>
              </Card>

              <Card className="p-4 text-xs">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Crosshair className="h-4 w-4 text-teal" /> Go To Coordinates
                </h2>
                <form onSubmit={handleJumpCoords} className="mt-2.5 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={jumpLat}
                      onChange={(e) => setJumpLat(e.target.value)}
                      placeholder="Lat"
                      className="rounded border border-surface-border px-2 py-1"
                    />
                    <input
                      type="text"
                      value={jumpLon}
                      onChange={(e) => setJumpLon(e.target.value)}
                      placeholder="Lon"
                      className="rounded border border-surface-border px-2 py-1"
                    />
                  </div>
                  <Button type="submit" variant="outline" size="sm" className="w-full">
                    Navigate
                  </Button>
                </form>
              </Card>

              {/* Dynamic Legend */}
              <Card className="p-4 text-xs">
                <h2 className="text-sm font-semibold text-navy">Legend & Attribution</h2>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className="inline-block h-3.5 w-3.5 rounded-sm border"
                    style={{ backgroundColor: style.fill_color, borderColor: style.outline_color }}
                  />
                  <span className="font-medium text-navy">{meta.geometry_type || 'Vector Layer'}</span>
                </div>
                <p className="mt-2 text-[11px] text-ink-muted">
                  Features: {meta.feature_count ?? 'N/A'} · Display CRS: {meta.display_crs}
                </p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  Attribution: {meta.attribution || meta.source_name}
                </p>
              </Card>
            </div>
          )}

          {/* Map Canvas & Feature Inspector */}
          <div className={`space-y-4 ${isFullscreen ? 'col-span-1' : 'lg:col-span-3'}`}>
            {isFullscreen && (
              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={() => setIsFullscreen(false)}>
                  <Minimize2 className="mr-1.5 h-3.5 w-3.5" /> Exit Fullscreen
                </Button>
              </div>
            )}

            <div className="relative h-[540px] w-full overflow-hidden rounded-lg border border-surface-border bg-slate-100">
              <div ref={containerRef} className="h-full w-full" />
              <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-md border border-slate-200 bg-white/95 px-3 py-1.5 font-mono text-xs text-navy shadow-sm">
                Lat: {cursorCoords.lat} | Lon: {cursorCoords.lon} | {meta.display_crs}
              </div>
            </div>

            {/* Feature Attribute Inspector */}
            <Card className="p-4 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <Info className="h-4 w-4 text-teal" /> Feature Attribute Inspector
                </h2>
                {selectedFeatureProps && (
                  <button
                    type="button"
                    onClick={() => setSelectedFeatureProps(null)}
                    className="text-teal hover:underline"
                  >
                    Clear Selection
                  </button>
                )}
              </div>
              {!selectedFeatureProps ? (
                <p className="mt-2 text-ink-muted">
                  Click any feature on the map to inspect its source attributes.
                </p>
              ) : (
                <dl className="mt-3 grid gap-2 border-t border-surface-border pt-3 sm:grid-cols-2">
                  {Object.entries(selectedFeatureProps).map(([k, v]) => (
                    <div key={k} className="rounded bg-surface-muted p-2">
                      <dt className="font-mono text-[11px] text-ink-muted">{k}</dt>
                      <dd className="mt-0.5 break-words font-medium text-navy">
                        {v === null || v === undefined ? 'null' : String(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
