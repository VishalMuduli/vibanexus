'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminAddMapPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mapCategory, setMapCategory] = useState('administrative');
  const [mapType, setMapType] = useState('Thematic Map');
  const [state, setState] = useState('');
  const [mapScale, setMapScale] = useState('');
  const [officialUrl, setOfficialUrl] = useState('https://www.surveyofindia.gov.in');
  const [licence, setLicence] = useState('Licence information not verified.');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.admin.maps.create({
        title: title.trim(),
        description: description.trim(),
        map_category: mapCategory,
        map_type: mapType.trim(),
        state: state.trim() || undefined,
        map_scale: mapScale.trim() || undefined,
        official_source_url: officialUrl.trim(),
        licence: licence.trim(),
      });
      router.push(`/admin/map-gallery/${created.map_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create map.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/map-gallery" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Map Gallery
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Register New Gallery Map</h2>
        {error ? <p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Map Title *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Map Description *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <select value={mapCategory} onChange={(e) => setMapCategory(e.target.value)} className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm">
            <option value="administrative">Administrative Maps</option>
            <option value="infrastructure">Infrastructure Maps</option>
            <option value="forest_environment">Forest and Environment</option>
            <option value="satellite_rs">Satellite and Remote Sensing</option>
            <option value="topographic">Topographic Maps</option>
            <option value="water_natural">Water and Natural Resources</option>
            <option value="project_planning">Project and Planning</option>
          </select>
          <input value={mapType} onChange={(e) => setMapType(e.target.value)} placeholder="Map Type (e.g. Thematic Map)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={state} onChange={(e) => setState(e.target.value)} placeholder="State (optional)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={mapScale} onChange={(e) => setMapScale(e.target.value)} placeholder="Scale (e.g. 1:50,000)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required type="url" value={officialUrl} onChange={(e) => setOfficialUrl(e.target.value)} placeholder="Official Source URL *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input required value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2"><Button type="submit" loading={saving}>Save Map</Button></div>
        </form>
      </Card>
    </div>
  );
}
