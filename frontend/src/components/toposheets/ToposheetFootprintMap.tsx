'use client';

import React, { useEffect, useRef, useState } from 'react';
import type L from 'leaflet';
import type { ToposheetRecord } from '@/types';

interface ToposheetFootprintMapProps {
  sheets: ToposheetRecord[];
  selectedSheetId?: string | null;
  onSelectSheet?: (sheet: ToposheetRecord) => void;
  onMapClickCoords?: (lat: number, lon: number) => void;
}

export function ToposheetFootprintMap({
  sheets,
  selectedSheetId,
  onSelectSheet,
  onMapClickCoords,
}: ToposheetFootprintMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [coords, setCoords] = useState({ lat: 22.5, lon: 79.0 });

  useEffect(() => {
    let mounted = true;
    async function init() {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import('leaflet')).default;
      if (!mounted || !containerRef.current) return;

      const map = leaflet.map(containerRef.current, { center: [22.5, 79.0], zoom: 5, minZoom: 4 });
      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
        })
        .addTo(map);

      const group = leaflet.layerGroup().addTo(map);
      layerGroupRef.current = group;

      map.on('mousemove', (e: L.LeafletMouseEvent) => {
        setCoords({ lat: Number(e.latlng.lat.toFixed(4)), lon: Number(e.latlng.lng.toFixed(4)) });
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        onMapClickCoords?.(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      });

      mapRef.current = map;
    }
    init();
    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [onMapClickCoords]);

  useEffect(() => {
    async function renderFootprints() {
      const map = mapRef.current;
      const group = layerGroupRef.current;
      if (!map || !group) return;
      const leaflet = (await import('leaflet')).default;

      group.clearLayers();
      const allBounds = leaflet.latLngBounds([]);

      sheets.forEach((sheet) => {
        const isSelected = sheet.sheet_id === selectedSheetId;
        const color = isSelected ? '#173B65' : sheet.availability_status === 'available' ? '#0F9D92' : '#64748B';

        let geom: GeoJSON.GeoJsonObject | null = null;
        if (sheet.footprint_geojson) {
          geom = sheet.footprint_geojson as unknown as GeoJSON.GeoJsonObject;
        } else if (sheet.bounding_box && sheet.bounding_box.length === 4) {
          const [minx, miny, maxx, maxy] = sheet.bounding_box;
          geom = {
            type: 'Polygon',
            coordinates: [[[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy], [minx, miny]]],
          } as GeoJSON.Polygon;
        }

        if (geom) {
          const layer = leaflet.geoJSON(geom, {
            style: { color, weight: isSelected ? 3 : 1.5, fillOpacity: isSelected ? 0.28 : 0.14 },
          });
          layer.bindTooltip(`${sheet.sheet_number}${sheet.scale ? ` (${sheet.scale})` : ''}`);
          layer.on('click', () => onSelectSheet?.(sheet));
          layer.addTo(group);
          const b = layer.getBounds();
          if (b.isValid()) allBounds.extend(b);
        }
      });

      if (allBounds.isValid()) {
        map.fitBounds(allBounds, { padding: [24, 24], maxZoom: 10 });
      }
    }
    renderFootprints();
  }, [sheets, selectedSheetId, onSelectSheet]);

  return (
    <div className="relative h-[440px] w-full overflow-hidden rounded-lg border border-surface-border bg-surface-muted">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 rounded-md border border-surface-border bg-white/95 px-3 py-1.5 text-[11px] text-navy shadow-sm">
        <span className="font-mono">Lat: {coords.lat} | Lon: {coords.lon}</span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-teal" /> Available
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" /> Metadata / External
        </span>
      </div>
    </div>
  );
}
