'use client';

import React, { useEffect, useRef, useState } from 'react';
import type L from 'leaflet';

interface IndiaGisMapProps {
  geojsonOverlay?: Record<string, unknown> | null;
  wmsUrl?: string;
  wmsLayers?: string;
  onMapClick?: (lat: number, lon: number) => void;
  markerCoords?: { lat: number; lon: number; label?: string } | null;
  resetSignal?: number;
}

export function IndiaGisMap({
  geojsonOverlay,
  wmsUrl,
  wmsLayers,
  onMapClick,
  markerCoords,
  resetSignal,
}: IndiaGisMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.Layer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const [coords, setCoords] = useState<{ lat: number; lon: number }>({ lat: 22.5, lon: 79.0 });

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
        setCoords({
          lat: Number(e.latlng.lat.toFixed(4)),
          lon: Number(e.latlng.lng.toFixed(4)),
        });
      });

      map.on('click', (e: L.LeafletMouseEvent) => {
        if (onMapClickRef.current) {
          onMapClickRef.current(
            Number(e.latlng.lat.toFixed(6)),
            Number(e.latlng.lng.toFixed(6))
          );
        }
      });

      mapRef.current = map;
    }

    initMap();

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    async function syncOverlays() {
      const map = mapRef.current;
      if (!map) return;
      const leaflet = (await import('leaflet')).default;

      if (overlayLayerRef.current) {
        map.removeLayer(overlayLayerRef.current);
        overlayLayerRef.current = null;
      }

      if (geojsonOverlay) {
        const layer = leaflet.geoJSON(geojsonOverlay as unknown as GeoJSON.GeoJsonObject, {
          style: { color: '#0F9D92', weight: 2, fillOpacity: 0.2 },
        });
        layer.addTo(map);
        overlayLayerRef.current = layer;
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [24, 24] });
        }
      } else if (wmsUrl && wmsLayers) {
        const wms = leaflet.tileLayer.wms(wmsUrl, {
          layers: wmsLayers,
          format: 'image/png',
          transparent: true,
        });
        wms.addTo(map);
        overlayLayerRef.current = wms;
      }
    }

    syncOverlays();
  }, [geojsonOverlay, wmsUrl, wmsLayers]);

  useEffect(() => {
    async function syncMarker() {
      const map = mapRef.current;
      if (!map) return;
      const leaflet = (await import('leaflet')).default;
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      if (markerCoords) {
        const marker = leaflet.circleMarker([markerCoords.lat, markerCoords.lon], {
          radius: 7,
          color: '#173B65',
          fillColor: '#0F9D92',
          fillOpacity: 0.9,
          weight: 2,
        });
        if (markerCoords.label) {
          marker.bindPopup(markerCoords.label);
        }
        marker.addTo(map);
        markerRef.current = marker;
      }
    }
    syncMarker();
  }, [markerCoords]);

  useEffect(() => {
    if (resetSignal && mapRef.current) {
      mapRef.current.setView([22.5, 79.0], 5);
    }
  }, [resetSignal]);

  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-lg border border-surface-border bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-md border border-slate-200 bg-white/95 px-3 py-1.5 font-mono text-xs text-navy shadow-sm">
        Lat: {coords.lat} | Lon: {coords.lon} | EPSG:4326
      </div>
    </div>
  );
}
