'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AddBoundaryPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [level, setLevel] = useState('state');
  const [parentId, setParentId] = useState('');
  const [stateName, setStateName] = useState('');
  const [districtName, setDistrictName] = useState('');
  const [officialCode, setOfficialCode] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [licence, setLicence] = useState('');
  const [geometryJson, setGeometryJson] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      let parsedGeometry: Record<string, unknown> | undefined;
      if (geometryJson.trim()) {
        parsedGeometry = JSON.parse(geometryJson) as Record<string, unknown>;
      }
      const created = await apiClient.admin.boundaries.create({
        name: name.trim(),
        level,
        parent_id: parentId.trim() || undefined,
        state_name: stateName.trim() || undefined,
        district_name: districtName.trim() || undefined,
        official_code: officialCode.trim() || undefined,
        source_name: sourceName.trim() || undefined,
        source_url: sourceUrl.trim() || undefined,
        licence: licence.trim() || undefined,
        geometry: parsedGeometry,
      });
      router.push(`/admin/administrative-boundaries/${created.boundary_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create boundary. Check GeoJSON syntax.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Add Administrative Boundary</h1>
        <Link href="/admin/administrative-boundaries" className="text-xs font-medium text-teal hover:underline">
          Back to Boundaries
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Boundary Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Administrative Level *</label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="state">State</option>
                <option value="union_territory">Union Territory</option>
                <option value="district">District</option>
                <option value="sub_district">Sub-District</option>
                <option value="tahasil">Tahasil</option>
                <option value="block">Block</option>
                <option value="gram_panchayat">Gram Panchayat</option>
                <option value="village">Village</option>
                <option value="ulb">Urban Local Body</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State Name</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">District Name</label>
              <input
                type="text"
                value={districtName}
                onChange={(e) => setDistrictName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Parent Boundary ID (Optional)</label>
              <input
                type="text"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                placeholder="e.g. bnd_..."
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official LGD / Census Code</label>
              <input
                type="text"
                value={officialCode}
                onChange={(e) => setOfficialCode(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Source Organization</label>
              <input
                type="text"
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="e.g. Survey of India"
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Source URL</label>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Licence</label>
            <input
              type="text"
              value={licence}
              onChange={(e) => setLicence(e.target.value)}
              className="w-full rounded-md border border-surface-border px-3 py-2"
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">GeoJSON Geometry (Polygon or MultiPolygon JSON)</label>
            <textarea
              rows={5}
              value={geometryJson}
              onChange={(e) => setGeometryJson(e.target.value)}
              placeholder='{"type":"Polygon","coordinates":[[[81,17.5],[87.5,17.5],[87.5,22.6],[81,22.6],[81,17.5]]]}'
              className="w-full rounded-md border border-surface-border p-3 font-mono text-xs"
            />
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Create Draft Boundary'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
