'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function ManualAddResourcePage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('gis_data');
  const [sourceAgency, setSourceAgency] = useState('');
  const [originalUrl, setOriginalUrl] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [fileFormat, setFileFormat] = useState('PDF');
  const [stateName, setStateName] = useState('');
  const [licence, setLicence] = useState('Licence information not verified');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setCreatedId(null);
    try {
      const created = await apiClient.adminConnectors.createManualResource({
        title: title.trim(),
        description: description.trim() || title.trim(),
        category,
        source_id: 'manual-admin',
        source_agency: sourceAgency.trim(),
        original_url: originalUrl.trim(),
        download_url: downloadUrl.trim() || undefined,
        download_origin: file ? 'official_hosted' : 'external_official',
        download_available: Boolean(file || downloadUrl.trim()),
        file_format: fileFormat,
        state: stateName.trim() || undefined,
        licence: licence.trim(),
      });
      if (file) {
        await apiClient.adminConnectors.uploadResourceFile(created.id, file);
      }
      setCreatedId(created.id);
      setTitle('');
      setDescription('');
      setOriginalUrl('');
      setDownloadUrl('');
      setFile(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save manual resource.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Manually Add Government Resource</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}
      {createdId && (
        <Card className="border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
          Draft resource created in Central Resource Catalogue (ID: <code>{createdId}</code>). Review and verify it in{' '}
          <Link href={`/admin/resources/${createdId}`} className="font-semibold underline">
            Resource Catalogue
          </Link>{' '}
          before publishing.
        </Card>
      )}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Resource Title *</label>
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
                <option value="gis_data">GIS Data</option>
                <option value="toposheet">Toposheet</option>
                <option value="government_document">Government Document</option>
                <option value="satellite_data">Satellite Data</option>
                <option value="map_gallery">Map Gallery</option>
                <option value="administrative_boundaries">Administrative Boundaries</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Government Department / Agency *</label>
              <input
                type="text"
                required
                value={sourceAgency}
                onChange={(e) => setSourceAgency(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Source URL *</label>
              <input
                type="url"
                required
                value={originalUrl}
                onChange={(e) => setOriginalUrl(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Direct Official Download URL (Optional)</label>
              <input
                type="url"
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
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
                <option value="PDF">PDF</option>
                <option value="GEOJSON">GeoJSON</option>
                <option value="SHP">SHP</option>
                <option value="KML">KML</option>
                <option value="KMZ">KMZ</option>
                <option value="GPKG">GPKG</option>
                <option value="GEOTIFF">GeoTIFF</option>
                <option value="CSV">CSV</option>
                <option value="XLSX">XLSX</option>
                <option value="DOCX">DOCX</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State / Coverage</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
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
            <label className="mb-1 block font-medium text-navy">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-surface-border p-3"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Upload Official File (Optional, stored in Firebase Storage)</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-md border border-surface-border p-2"
            />
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Draft Resource'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
