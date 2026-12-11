'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AddForestEnvDatasetPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('forest_boundaries');
  const [department, setDepartment] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [officialWebsite, setOfficialWebsite] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [stateName, setStateName] = useState('');
  const [districtName, setDistrictName] = useState('');
  const [forestDivision, setForestDivision] = useState('');
  const [referenceYear, setReferenceYear] = useState('');
  const [fileFormat, setFileFormat] = useState('GEOJSON');
  const [licence, setLicence] = useState('Licence information not verified.');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.adminForestEnvironment.createDataset({
        title: title.trim(),
        description: description.trim() || title.trim(),
        environment_category: category,
        department: department.trim(),
        source_name: sourceName.trim(),
        official_source_website: officialWebsite.trim(),
        source_url: sourceUrl.trim(),
        state: stateName.trim() || undefined,
        district: districtName.trim() || undefined,
        forest_division: forestDivision.trim() || undefined,
        reference_year: referenceYear.trim() || undefined,
        file_format: fileFormat,
        licence: licence.trim(),
      });
      if (file) {
        await apiClient.adminForestEnvironment.uploadFile(created.resource_id, file);
      }
      router.push(`/admin/forest-environment/${created.resource_id}/versions`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register dataset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Register Forest & Environment Dataset</h1>
        <Link href="/admin/forest-environment" className="text-xs font-medium text-teal hover:underline">
          Back to Forest & Env Admin
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Dataset Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="forest_boundaries">Forest Boundaries</option>
                <option value="forest_cover">Forest Cover & Density</option>
                <option value="lulc">Land Use / Land Cover</option>
                <option value="protected_areas">Protected Areas</option>
                <option value="wildlife_biodiversity">Wildlife & Biodiversity</option>
                <option value="environmental_data">Environmental Monitoring</option>
                <option value="water_wetlands">Water Bodies & Wetlands</option>
                <option value="coastal_mangrove">Coastal & Mangrove Areas</option>
                <option value="soil_terrain">Soil & Terrain</option>
                <option value="forest_admin_boundaries">Forest Administrative Boundaries</option>
                <option value="other_environmental">Other Environmental Resources</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Department *</label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Source Name *</label>
              <input
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Source Website *</label>
              <input
                type="url"
                required
                value={officialWebsite}
                onChange={(e) => setOfficialWebsite(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Dataset Source URL *</label>
              <input
                type="url"
                required
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="e.g. Odisha"
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">District</label>
              <input
                type="text"
                value={districtName}
                onChange={(e) => setDistrictName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Forest Division</label>
              <input
                type="text"
                value={forestDivision}
                onChange={(e) => setForestDivision(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Reference Year</label>
              <input
                type="text"
                value={referenceYear}
                onChange={(e) => setReferenceYear(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">File Format *</label>
              <select
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="GEOJSON">GeoJSON</option>
                <option value="SHP">SHP</option>
                <option value="KML">KML</option>
                <option value="KMZ">KMZ</option>
                <option value="GPKG">GeoPackage</option>
                <option value="GEOTIFF">GeoTIFF</option>
                <option value="CSV">CSV</option>
                <option value="PDF">PDF</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Licence *</label>
              <input
                type="text"
                required
                value={licence}
                onChange={(e) => setLicence(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Description *</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-surface-border p-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Upload Authorized GIS / Document File (Optional)</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-md border border-surface-border p-2"
            />
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Draft Dataset'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
