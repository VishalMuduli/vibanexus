'use client';

import React from 'react';
import type { ResourceCategory, ResourceFormat, ResourceSource } from '@/types';

const FORMAT_OPTIONS: ResourceFormat[] = [
  'GEOJSON',
  'SHP',
  'KML',
  'KMZ',
  'GPKG',
  'WMS',
  'WMTS',
  'GEOTIFF',
  'DEM',
  'DXF',
  'PDF',
  'CSV',
];

const CATEGORY_OPTIONS: { value: ResourceCategory; label: string }[] = [
  { value: 'kml_kmz', label: 'KML / KMZ Files' },
  { value: 'shapefiles', label: 'Shapefiles' },
  { value: 'geojson', label: 'GeoJSON' },
  { value: 'geopackage', label: 'GeoPackage' },
  { value: 'dem', label: 'DEM Data' },
  { value: 'geotiff_raster', label: 'GeoTIFF / Raster Data' },
  { value: 'pdf_maps', label: 'PDF Maps' },
  { value: 'image_maps', label: 'PNG / JPG Maps' },
  { value: 'cad_dxf', label: 'CAD / DXF Files' },
  { value: 'coordinate_data', label: 'Coordinate Data' },
  { value: 'gis_reference', label: 'GIS Reference Files' },
  { value: 'other', label: 'Other Spatial Data' },
];

interface FilterPanelProps {
  category?: string;
  onCategoryChange?: (val: string) => void;
  hideCategoryFilter?: boolean;
  fileFormat: string;
  onFileFormatChange: (val: string) => void;
  sourceId: string;
  onSourceIdChange: (val: string) => void;
  sortBy: 'updated_at' | 'title' | 'source_agency';
  onSortByChange: (val: 'updated_at' | 'title' | 'source_agency') => void;
  sources: ResourceSource[];
}

export function FilterPanel({
  category = '',
  onCategoryChange,
  hideCategoryFilter = false,
  fileFormat,
  onFileFormatChange,
  sourceId,
  onSourceIdChange,
  sortBy,
  onSortByChange,
  sources,
}: FilterPanelProps) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-surface-border bg-surface-muted p-3">
      {!hideCategoryFilter && onCategoryChange ? (
        <select
          value={category}
          onChange={(e) => onCategoryChange(e.target.value)}
          aria-label="Filter by category"
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-teal focus:outline-none"
        >
          <option value="">All Categories</option>
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      ) : null}

      <select
        value={fileFormat}
        onChange={(e) => onFileFormatChange(e.target.value)}
        aria-label="Filter by format"
        className="rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-teal focus:outline-none"
      >
        <option value="">All Formats</option>
        {FORMAT_OPTIONS.map((fmt) => (
          <option key={fmt} value={fmt}>
            {fmt}
          </option>
        ))}
      </select>

      <select
        value={sourceId}
        onChange={(e) => onSourceIdChange(e.target.value)}
        aria-label="Filter by source"
        className="rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-teal focus:outline-none"
      >
        <option value="">All Sources</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <select
        value={sortBy}
        onChange={(e) => onSortByChange(e.target.value as 'updated_at' | 'title' | 'source_agency')}
        aria-label="Sort resources"
        className="rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-ink focus:border-teal focus:outline-none"
      >
        <option value="updated_at">Recently Updated</option>
        <option value="title">Title (A–Z)</option>
        <option value="source_agency">Source Agency</option>
      </select>
    </div>
  );
}
