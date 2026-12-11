'use client';

import React, { useState } from 'react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';

export default function AdminResourcesPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sourceId, setSourceId] = useState('src-soi');
  const [sourceAgency, setSourceAgency] = useState('Survey of India');
  const [originalUrl, setOriginalUrl] = useState('');
  const [category, setCategory] = useState('gis_data');
  const [fileFormat, setFileFormat] = useState('GEOJSON');
  const [licence, setLicence] = useState('National Geospatial Policy / SOI Terms');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const created = await apiClient.admin.createResource(
        {
          title,
          description,
          category,
          source_id: sourceId,
          source_agency: sourceAgency,
          original_url: originalUrl,
          download_origin: 'external_official',
          file_format: fileFormat,
          licence,
          tags: [],
        },
        'dev-admin-token'
      );
      setStatusMsg(`Created resource '${created.title}' (${created.id}).`);
      setTitle('');
      setDescription('');
      setOriginalUrl('');
    } catch (err) {
      setStatusMsg(err instanceof ApiClientError ? err.message : 'Failed to create resource.');
    }
  };

  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">Register Verified Resource</h2>
      <p className="mt-1 text-xs text-slate-500">
        All entries require original agency attribution, official URL, format, and licence.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Resource Title"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <textarea
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Official description & spatial coverage"
          rows={3}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <input
          required
          type="url"
          value={originalUrl}
          onChange={(e) => setOriginalUrl(e.target.value)}
          placeholder="Original Official URL (https://...)"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          value={sourceAgency}
          onChange={(e) => setSourceAgency(e.target.value)}
          placeholder="Source Agency"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="toposheet">Toposheet</option>
          <option value="gis_data">GIS Data</option>
          <option value="government_document">Government Document</option>
          <option value="satellite_data">Satellite Data</option>
          <option value="map_gallery">Map Gallery</option>
        </select>
        <select
          value={fileFormat}
          onChange={(e) => setFileFormat(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="GEOJSON">GeoJSON</option>
          <option value="SHP">Shapefile (SHP)</option>
          <option value="KML">KML</option>
          <option value="KMZ">KMZ</option>
          <option value="WMS">WMS</option>
          <option value="WMTS">WMTS</option>
          <option value="GEOTIFF">GeoTIFF</option>
          <option value="DEM">DEM</option>
          <option value="PDF">PDF</option>
        </select>
        <input
          required
          value={licence}
          onChange={(e) => setLicence(e.target.value)}
          placeholder="Licence"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          placeholder="Source ID (e.g., src-soi)"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
          >
            Save Resource
          </button>
        </div>
      </form>

      {statusMsg ? (
        <p className="mt-4 rounded-md bg-slate-100 p-3 text-xs text-navy">{statusMsg}</p>
      ) : null}
    </Card>
  );
}
