'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Info, Layers, MapPin, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GISInspectionResult } from '@/types';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

const INDIA_STATES = [
  'All India',
  'Odisha',
  'Maharashtra',
  'Karnataka',
  'Tamil Nadu',
  'Gujarat',
  'Rajasthan',
  'Uttar Pradesh',
  'West Bengal',
  'Assam',
  'Kerala',
];

export default function IndiaGisExplorerPage() {
  const [selectedState, setSelectedState] = useState('All India');
  const [districtQuery, setDistrictQuery] = useState('');
  const [inspection, setInspection] = useState<GISInspectionResult | null>(null);
  const [layerVisible, setLayerVisible] = useState(true);
  const [wmsUrl, setWmsUrl] = useState('');
  const [wmsLayers, setWmsLayers] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.inspectGisFile(file);
      setInspection(result);
      setLayerVisible(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to inspect GIS file.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'India GIS Explorer' }]} />
      </div>

      <div className="mb-6">
        <h1>India GIS Explorer</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Interactive map exploration with basemap switching, GeoJSON/KML/KMZ inspection, and OGC WMS/WMTS layer integration.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        {/* Left Control & Layer Panel */}
        <div className="space-y-4 lg:col-span-1">
          <Card className="p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <MapPin className="h-4 w-4 text-teal" /> Location & Region
            </h2>
            <div className="mt-3 space-y-2.5">
              <select
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                aria-label="Select State"
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink focus:border-teal focus:outline-none"
              >
                {INDIA_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={districtQuery}
                onChange={(e) => setDistrictQuery(e.target.value)}
                placeholder="District or place name..."
                aria-label="Search district or location"
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink focus:border-teal focus:outline-none"
              />
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <Layers className="h-4 w-4 text-teal" /> Layer Panel
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Upload a GeoJSON, KML, KMZ, SHP, or GeoTIFF file to inspect and preview, or connect an OGC WMS endpoint.
            </p>
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-surface-border bg-surface-muted px-3 py-3 text-xs font-medium text-navy hover:border-teal">
              <Upload className="h-4 w-4 text-teal" />
              <span>{loading ? 'Inspecting...' : 'Load Local GIS File'}</span>
              <input
                type="file"
                accept=".geojson,.json,.kml,.kmz,.shp,.zip,.tif,.tiff"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="mt-3 space-y-2 border-t border-surface-border pt-3">
              <input
                type="url"
                value={wmsUrl}
                onChange={(e) => setWmsUrl(e.target.value)}
                placeholder="OGC WMS Endpoint URL"
                className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={wmsLayers}
                onChange={(e) => setWmsLayers(e.target.value)}
                placeholder="WMS Layer Name"
                className="w-full rounded-md border border-surface-border px-2.5 py-1.5 text-xs"
              />
            </div>

            {inspection ? (
              <div className="mt-3 flex items-center justify-between rounded-md border border-surface-border bg-surface-muted px-3 py-2 text-xs">
                <span className="font-medium text-navy">Uploaded Layer ({inspection.format})</span>
                <button
                  type="button"
                  onClick={() => setLayerVisible((v) => !v)}
                  aria-label="Toggle layer visibility"
                  className="text-teal-dark hover:text-navy"
                >
                  {layerVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            ) : null}
          </Card>

          <Card className="p-4 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-navy">
              <Info className="h-4 w-4 text-teal" /> Map Info & Legend
            </h2>
            <p className="mt-2 text-ink-muted">
              Region Focus: <strong className="text-navy">{selectedState}</strong>
              {districtQuery ? ` (${districtQuery})` : ''}
            </p>
            <div className="mt-2 flex items-center gap-2 text-ink-muted">
              <span className="inline-block h-3 w-3 rounded-sm border border-teal bg-teal/20" />
              <span>Active Vector / GeoJSON Overlay</span>
            </div>
            {inspection ? (
              <dl className="mt-3 space-y-1 border-t border-surface-border pt-2 text-ink-muted">
                <div className="flex justify-between">
                  <dt>Format:</dt>
                  <dd><StatusBadge variant="teal">{inspection.format}</StatusBadge></dd>
                </div>
                <div className="flex justify-between">
                  <dt>CRS:</dt>
                  <dd className="font-mono text-navy">{inspection.crs || 'Unknown'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Features:</dt>
                  <dd className="font-mono text-navy">{inspection.feature_count ?? 'N/A'}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-[11px] text-ink-muted">
                No custom layers loaded. ViBa Nexus only displays verified or user-loaded layers.
              </p>
            )}
          </Card>

          {error ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          ) : null}
        </div>

        {/* Main Interactive Map */}
        <div className="lg:col-span-3">
          <IndiaGisMap
            geojsonOverlay={layerVisible ? inspection?.preview_geojson || null : null}
            wmsUrl={layerVisible && wmsUrl ? wmsUrl : undefined}
            wmsLayers={layerVisible && wmsLayers ? wmsLayers : undefined}
          />
        </div>
      </div>
    </div>
  );
}
