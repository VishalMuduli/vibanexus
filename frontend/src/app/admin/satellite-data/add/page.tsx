'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminAddSatellitePage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [productCategory, setProductCategory] = useState('optical');
  const [missionName, setMissionName] = useState('');
  const [sensorName, setSensorName] = useState('');
  const [acquisitionDate, setAcquisitionDate] = useState('');
  const [resolution, setResolution] = useState('');
  const [officialUrl, setOfficialUrl] = useState('https://bhuvan.nrsc.gov.in');
  const [licence, setLicence] = useState('NRSC/ISRO Bhuvan Open Data Terms');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.admin.satelliteData.create({
        title: title.trim(),
        description: description.trim(),
        product_category: productCategory,
        mission_name: missionName.trim() || undefined,
        sensor_name: sensorName.trim() || undefined,
        acquisition_date: acquisitionDate || undefined,
        spatial_resolution: resolution.trim() || undefined,
        official_source_url: officialUrl.trim(),
        licence: licence.trim(),
      });
      router.push(`/admin/satellite-data/${created.resource_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create satellite product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/satellite-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Satellite Data
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Add Satellite Product Record</h2>
        {error ? <p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Product Title *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Official Description *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <select value={productCategory} onChange={(e) => setProductCategory(e.target.value)} className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm">
            <option value="optical">Optical Satellite Imagery</option>
            <option value="radar">Radar Satellite Data (SAR)</option>
            <option value="land_environment">Land and Environment</option>
            <option value="elevation">Elevation and Terrain (DEM)</option>
            <option value="thematic_derived">Thematic and Derived (NDVI/NDWI)</option>
          </select>
          <input value={missionName} onChange={(e) => setMissionName(e.target.value)} placeholder="Mission (e.g. Cartosat-3)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={sensorName} onChange={(e) => setSensorName(e.target.value)} placeholder="Sensor (e.g. LISS-IV)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Spatial Resolution (e.g. 5.8 m)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input type="date" value={acquisitionDate} onChange={(e) => setAcquisitionDate(e.target.value)} className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required type="url" value={officialUrl} onChange={(e) => setOfficialUrl(e.target.value)} placeholder="Official Source URL *" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2"><Button type="submit" loading={saving}>Save Product</Button></div>
        </form>
      </Card>
    </div>
  );
}
