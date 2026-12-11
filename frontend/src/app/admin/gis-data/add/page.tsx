'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminAddGisDataPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [datasetType, setDatasetType] = useState('vector');
  const [fileFormat, setFileFormat] = useState('GEOJSON');
  const [subcategory, setSubcategory] = useState('Vector Data');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [epsgCode, setEpsgCode] = useState('EPSG:4326');
  const [originalUrl, setOriginalUrl] = useState('');
  const [licence, setLicence] = useState('Licence information not verified.');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.admin.gisData.create({
        title: title.trim(),
        description: description.trim(),
        dataset_type: datasetType,
        file_format: fileFormat,
        subcategory,
        state: state.trim() || undefined,
        district: district.trim() || undefined,
        epsg_code: epsgCode.trim() || undefined,
        original_url: originalUrl.trim(),
        licence: licence.trim(),
      });
      router.push(`/admin/gis-data/${created.resource_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create GIS dataset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/gis-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to GIS Data
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Add GIS Dataset Record</h2>
        {error ? <p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dataset Title *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Official Description *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <select value={datasetType} onChange={(e) => setDatasetType(e.target.value)} className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm">
            <option value="vector">Vector</option>
            <option value="raster">Raster</option>
            <option value="map_service">Map Service</option>
          </select>
          <select value={fileFormat} onChange={(e) => setFileFormat(e.target.value)} className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm">
            <option value="SHP">Shapefile (SHP)</option>
            <option value="GEOJSON">GeoJSON</option>
            <option value="GPKG">GeoPackage (GPKG)</option>
            <option value="KML">KML</option>
            <option value="KMZ">KMZ</option>
            <option value="GEOTIFF">GeoTIFF</option>
            <option value="DEM">DEM</option>
            <option value="WMS">WMS</option>
          </select>
          <input value={subcategory} onChange={(e) => setSubcategory(e.target.value)} placeholder="Subcategory" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={epsgCode} onChange={(e) => setEpsgCode(e.target.value)} placeholder="EPSG Code" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={state} onChange={(e) => setState(e.target.value)} placeholder="State" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required type="url" value={originalUrl} onChange={(e) => setOriginalUrl(e.target.value)} placeholder="Official Source URL *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input required value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2"><Button type="submit" loading={saving}>Save GIS Dataset</Button></div>
        </form>
      </Card>
    </div>
  );
}
