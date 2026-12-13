'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, ResourceCategory, ResourceFormat, ResourceSource } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

const CATEGORIES: { value: ResourceCategory; label: string }[] = [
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
  { value: 'gis_data', label: 'GIS Data' },
  { value: 'satellite_data', label: 'Satellite Data' },
  { value: 'map_gallery', label: 'Map Gallery' },
  { value: 'map_services', label: 'Map Services (WMS/WMTS)' },
  { value: 'administrative_boundaries', label: 'Administrative Boundaries' },
  { value: 'environmental_data', label: 'Environmental Data' },
  { value: 'infrastructure_data', label: 'Infrastructure Data' },
  { value: 'water_resources', label: 'Water Resources' },
  { value: 'forest_land_use', label: 'Forest and Land Use Data' },
  { value: 'other', label: 'Other Spatial Data' },
];

const FORMATS: ResourceFormat[] = [
  'SHP',
  'GEOJSON',
  'KML',
  'KMZ',
  'GPKG',
  'GEOTIFF',
  'TIFF',
  'DEM',
  'DXF',
  'CAD',
  'PDF',
  'PNG',
  'JPEG',
  'CSV',
  'XLSX',
  'DOCX',
  'WMS',
  'WMTS',
  'WFS',
  'XYZ_TILES',
  'OTHER',
];

interface ResourceFormProps {
  initialData?: CatalogueResource;
  mode: 'create' | 'edit';
}

export function ResourceForm({ initialData, mode }: ResourceFormProps) {
  const router = useRouter();
  const [sources, setSources] = useState<ResourceSource[]>([]);

  // 1. Basic Information
  const [title, setTitle] = useState(initialData?.title || '');
  const [shortDescription, setShortDescription] = useState(initialData?.short_description || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [category, setCategory] = useState<ResourceCategory>(initialData?.category || 'gis_data');
  const [subcategory, setSubcategory] = useState(initialData?.subcategory || '');
  const [tagsText, setTagsText] = useState((initialData?.tags || []).join(', '));

  // 2. Geographic Coverage
  const [state, setState] = useState(initialData?.state || '');
  const [district, setDistrict] = useState(initialData?.district || '');
  const [geographicCoverage, setGeographicCoverage] = useState(initialData?.geographic_coverage || 'India');

  // 3. Resource Source & Publisher
  const [sourceId, setSourceId] = useState(initialData?.source_id || 'src-viba');
  const [sourceAgency, setSourceAgency] = useState(initialData?.source_agency || 'ViBa Nexus');
  const [originalUrl, setOriginalUrl] = useState(initialData?.original_url || '');
  const [downloadUrl, setDownloadUrl] = useState(initialData?.download_url || '');
  const [downloadOrigin, setDownloadOrigin] = useState(initialData?.download_origin || 'official_hosted');

  // 4. File Information
  const [fileFormat, setFileFormat] = useState<ResourceFormat>(initialData?.file_format || 'GEOJSON');
  const [fileSize, setFileSize] = useState(initialData?.file_size || '');
  const [downloadAvailable, setDownloadAvailable] = useState(initialData?.download_available ?? false);
  const [previewAvailable, setPreviewAvailable] = useState(initialData?.preview_available ?? false);

  // 5. GIS Metadata (dynamic — hidden for ordinary PDF documents)
  const [crs, setCrs] = useState(initialData?.crs || '');
  const [epsgCode, setEpsgCode] = useState(initialData?.epsg_code || '');
  const [mapSheetNumber, setMapSheetNumber] = useState(initialData?.map_sheet_number || '');
  const [mapScale, setMapScale] = useState(initialData?.map_scale || '');

  // 6. Publication Information
  const [publicationDate, setPublicationDate] = useState(initialData?.publication_date || '');
  const [version, setVersion] = useState(initialData?.version || '1.0');
  const [updateDescription, setUpdateDescription] = useState('');

  // 7. Licensing
  const [licence, setLicence] = useState(initialData?.licence || 'Licence information not verified.');
  const [licenceUrl, setLicenceUrl] = useState(initialData?.licence_url || '');
  const [attributionRequired, setAttributionRequired] = useState(initialData?.attribution_required ?? true);

  // 8 & 9. Workflow Action
  const [targetStatus, setTargetStatus] = useState<'draft' | 'pending_verification'>('pending_verification');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const isDocumentOnly = (category === 'gis_reference' || category === 'pdf_maps') && fileFormat === 'PDF';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload: Record<string, unknown> = {
      title: title.trim(),
      short_description: shortDescription.trim() || undefined,
      description: description.trim(),
      category,
      subcategory: subcategory.trim() || undefined,
      tags: tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      state: state.trim() || undefined,
      district: district.trim() || undefined,
      geographic_coverage: geographicCoverage.trim() || undefined,
      source_id: sourceId,
      source_agency: sourceAgency.trim(),
      original_url: originalUrl.trim(),
      download_url: downloadUrl.trim() || undefined,
      download_origin: downloadOrigin,
      download_available: downloadAvailable,
      preview_available: previewAvailable,
      file_format: fileFormat,
      available_formats: [fileFormat],
      file_size: fileSize.trim() || undefined,
      crs: isDocumentOnly ? undefined : crs.trim() || undefined,
      epsg_code: isDocumentOnly ? undefined : epsgCode.trim() || undefined,
      map_sheet_number: isDocumentOnly ? undefined : mapSheetNumber.trim() || undefined,
      map_scale: isDocumentOnly ? undefined : mapScale.trim() || undefined,
      publication_date: publicationDate.trim() || undefined,
      version: version.trim() || '1.0',
      licence: licence.trim() || 'Licence information not verified.',
      licence_url: licenceUrl.trim() || undefined,
      attribution_required: attributionRequired,
      resource_status: mode === 'create' ? targetStatus : initialData?.resource_status,
    };

    if (mode === 'edit' && updateDescription.trim()) {
      payload.update_description = updateDescription.trim();
    }

    try {
      if (mode === 'create') {
        const created = await apiClient.admin.createResource(payload);
        router.push(`/admin/resources/${created.id}`);
      } else if (initialData) {
        await apiClient.admin.updateResource(initialData.id, payload);
        router.push(`/admin/resources/${initialData.id}`);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to save resource.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      ) : null}

      {/* 1. Basic Information */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">1. Basic Information</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Resource Title *"
            className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            placeholder="Short Summary (optional)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
          />
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Full Official Description *"
            className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ResourceCategory)}
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <input
            value={subcategory}
            onChange={(e) => setSubcategory(e.target.value)}
            placeholder="Subcategory (e.g. District Boundaries)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Tags (comma separated)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
          />
        </div>
      </Card>

      {/* 2. Geographic Coverage */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">2. Geographic Coverage</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <input
            value={state}
            onChange={(e) => setState(e.target.value)}
            placeholder="State (e.g. Odisha)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder="District (e.g. Sundargarh)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            value={geographicCoverage}
            onChange={(e) => setGeographicCoverage(e.target.value)}
            placeholder="Coverage (e.g. National / State)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
        </div>
      </Card>

      {/* 3. Resource Source */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">3. Resource Source &amp; Publisher</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <select
            value={sourceId}
            onChange={(e) => {
              const id = e.target.value;
              setSourceId(id);
              const found = sources.find((s) => s.id === id);
              if (found) setSourceAgency(found.name);
            }}
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          >
            {sources.length === 0 ? (
              <option value="src-viba">ViBa Nexus</option>
            ) : (
              sources.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))
            )}
          </select>
          <input
            required
            value={sourceAgency}
            onChange={(e) => setSourceAgency(e.target.value)}
            placeholder="Publisher / Source Name *"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            required
            type="url"
            value={originalUrl}
            onChange={(e) => setOriginalUrl(e.target.value)}
            placeholder="Resource Reference URL *"
            className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            type="url"
            value={downloadUrl}
            onChange={(e) => setDownloadUrl(e.target.value)}
            placeholder="Authorized Direct Download URL (optional)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <select
            value={downloadOrigin}
            onChange={(e) => setDownloadOrigin(e.target.value as typeof downloadOrigin)}
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          >
            <option value="external_official">External Official Source</option>
            <option value="official_hosted">Hosted by ViBa Nexus</option>
            <option value="metadata_only">Metadata Only</option>
          </select>
        </div>
      </Card>

      {/* 4. File Information */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">4. File Information</h2>
        <p className="mt-1 text-xs text-ink-muted">
          For Shapefiles, package .shp, .shx, .dbf, and .prj together as one dataset archive.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <select
            value={fileFormat}
            onChange={(e) => setFileFormat(e.target.value as ResourceFormat)}
            className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm"
          >
            {FORMATS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <input
            value={fileSize}
            onChange={(e) => setFileSize(e.target.value)}
            placeholder="File Size (e.g. 14.2 MB)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={downloadAvailable}
              onChange={(e) => setDownloadAvailable(e.target.checked)}
            />
            Authorized direct download available
          </label>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={previewAvailable}
              onChange={(e) => setPreviewAvailable(e.target.checked)}
            />
            Interactive GIS preview available
          </label>
        </div>
      </Card>

      {/* 5. GIS Metadata (dynamic) */}
      {!isDocumentOnly ? (
        <Card className="p-6">
          <h2 className="text-base font-semibold text-navy">5. GIS Metadata</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <input
              value={crs}
              onChange={(e) => setCrs(e.target.value)}
              placeholder="CRS (e.g. WGS 84)"
              className="rounded-md border border-surface-border px-3 py-2 text-sm"
            />
            <input
              value={epsgCode}
              onChange={(e) => setEpsgCode(e.target.value)}
              placeholder="EPSG Code (e.g. EPSG:4326)"
              className="rounded-md border border-surface-border px-3 py-2 text-sm"
            />
            <input
              value={mapSheetNumber}
              onChange={(e) => setMapSheetNumber(e.target.value)}
              placeholder="Map Sheet Number (if applicable)"
              className="rounded-md border border-surface-border px-3 py-2 text-sm"
            />
            <input
              value={mapScale}
              onChange={(e) => setMapScale(e.target.value)}
              placeholder="Map Scale (e.g. 1:50,000)"
              className="rounded-md border border-surface-border px-3 py-2 text-sm"
            />
          </div>
        </Card>
      ) : null}

      {/* 6. Publication Information */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">6. Publication & Version Information</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <input
            value={publicationDate}
            onChange={(e) => setPublicationDate(e.target.value)}
            placeholder="Publication Date / Year (e.g. 2024)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="Version (e.g. 1.0)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          {mode === 'edit' ? (
            <input
              value={updateDescription}
              onChange={(e) => setUpdateDescription(e.target.value)}
              placeholder="Describe what changed in this update..."
              className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2"
            />
          ) : null}
        </div>
      </Card>

      {/* 7. Licensing */}
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">7. Licensing & Attribution</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <input
            required
            value={licence}
            onChange={(e) => setLicence(e.target.value)}
            placeholder="Licence Name *"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <input
            type="url"
            value={licenceUrl}
            onChange={(e) => setLicenceUrl(e.target.value)}
            placeholder="Licence Terms URL (optional)"
            className="rounded-md border border-surface-border px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-xs text-ink sm:col-span-2">
            <input
              type="checkbox"
              checked={attributionRequired}
              onChange={(e) => setAttributionRequired(e.target.checked)}
            />
            Attribution to ViBa Nexus / publisher required
          </label>
        </div>
      </Card>

      {/* 8 & 9. Verification & Publishing */}
      <Card className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-navy">8 & 9. Verification & Workflow</h2>
          <p className="text-xs text-ink-muted">
            Resources must be verified before they can be published to the public catalogue.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {mode === 'create' ? (
            <select
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as 'draft' | 'pending_verification')}
              className="rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy"
            >
              <option value="draft">Save as Draft</option>
              <option value="pending_verification">Submit for Verification</option>
            </select>
          ) : null}
          <Button type="submit" loading={saving}>
            {mode === 'create' ? 'Save Resource' : 'Update Resource'}
          </Button>
        </div>
      </Card>
    </form>
  );
}
