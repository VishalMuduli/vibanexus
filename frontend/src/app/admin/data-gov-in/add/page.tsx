'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AddDataGovInDatasetPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Geography and GIS');
  const [officialDatasetUrl, setOfficialDatasetUrl] = useState('');
  const [datasetIdentifier, setDatasetIdentifier] = useState('');
  const [publishingDepartment, setPublishingDepartment] = useState('');
  const [officialDownloadUrl, setOfficialDownloadUrl] = useState('');
  const [stateName, setStateName] = useState('');
  const [fileFormat, setFileFormat] = useState('CSV');
  const [licence, setLicence] = useState('Government Open Data License - India (GODL)');
  const [file, setFile] = useState<File | null>(null);
  const [submitForVerification, setSubmitForVerification] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.dataGovIn.listCategories().then(setCategories).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.adminDataGovIn.createDataset({
        title: title.trim(),
        description: description.trim() || title.trim(),
        dataset_category: category,
        official_dataset_url: officialDatasetUrl.trim(),
        dataset_identifier: datasetIdentifier.trim() || undefined,
        publishing_department: publishingDepartment.trim(),
        official_download_url: officialDownloadUrl.trim() || undefined,
        state: stateName.trim() || undefined,
        file_format: fileFormat,
        licence: licence.trim(),
        submit_for_verification: submitForVerification,
      });
      if (file) {
        await apiClient.adminDataGovIn.uploadFile(created.dataset_id, file);
      }
      router.push(`/admin/data-gov-in/${created.dataset_id}/versions`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register dataset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Register Data.gov.in Dataset</h1>
        <Link href="/admin/data-gov-in" className="text-xs font-medium text-teal hover:underline">
          Back to Data.gov.in Admin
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
                {(categories.length > 0 ? categories : ['Geography and GIS', 'Other Government Data']).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Data.gov.in Page URL *</label>
              <input
                type="url"
                required
                value={officialDatasetUrl}
                onChange={(e) => setOfficialDatasetUrl(e.target.value)}
                placeholder="https://www.data.gov.in/resource/..."
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Publishing Department *</label>
              <input
                type="text"
                required
                value={publishingDepartment}
                onChange={(e) => setPublishingDepartment(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Dataset Identifier (Optional)</label>
              <input
                type="text"
                value={datasetIdentifier}
                onChange={(e) => setDatasetIdentifier(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Download URL (Optional)</label>
              <input
                type="url"
                value={officialDownloadUrl}
                onChange={(e) => setOfficialDownloadUrl(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State / Geographic Coverage</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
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
                <option value="CSV">CSV</option>
                <option value="XLSX">XLSX</option>
                <option value="PDF">PDF</option>
                <option value="GEOJSON">GeoJSON</option>
                <option value="SHP">SHP</option>
                <option value="KML">KML</option>
                <option value="KMZ">KMZ</option>
                <option value="GPKG">GPKG</option>
                <option value="GEOTIFF">GeoTIFF</option>
                <option value="JSON">JSON</option>
              </select>
            </div>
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
            <label className="mb-1 block font-medium text-navy">Upload Official Dataset File (Optional)</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-md border border-surface-border p-2"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-navy">
            <input
              type="checkbox"
              checked={submitForVerification}
              onChange={(e) => setSubmitForVerification(e.target.checked)}
            />
            Submit immediately for Super Admin verification (otherwise saves as Draft)
          </label>

          <Button type="submit" disabled={saving}>
            {saving ? 'Registering...' : 'Save Dataset'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
