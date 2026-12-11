'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminAddToposheetPage() {
  const router = useRouter();
  const [sheetNumber, setSheetNumber] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [scale, setScale] = useState('1:50,000');
  const [mapSeries, setMapSeries] = useState('Open Series Map');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [officialUrl, setOfficialUrl] = useState('https://onlinemaps.surveyofindia.gov.in/');
  const [licence, setLicence] = useState('SOI Open Series Map Terms');
  const [bboxText, setBboxText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    let bounding_box: number[] | undefined;
    if (bboxText.trim()) {
      const parts = bboxText.split(',').map((p) => Number(p.trim()));
      if (parts.length !== 4 || parts.some(Number.isNaN)) {
        setError('Bounding box must be 4 comma-separated numbers: minLon, minLat, maxLon, maxLat.');
        setSaving(false);
        return;
      }
      bounding_box = parts;
    }

    try {
      const created = await apiClient.admin.toposheets.create({
        sheet_number: sheetNumber.trim(),
        sheet_name: sheetName.trim() || undefined,
        scale: scale || undefined,
        map_series: mapSeries || undefined,
        state: state.trim() || undefined,
        district: district.trim() || undefined,
        bounding_box,
        official_source_url: officialUrl.trim(),
        available_formats: ['PDF'],
        licence: licence.trim(),
      });
      router.push(`/admin/toposheets/${created.sheet_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create toposheet.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Toposheets
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Add Toposheet Record</h2>
        {error ? <p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={sheetNumber} onChange={(e) => setSheetNumber(e.target.value)} placeholder="Sheet Number (e.g. 73C/1) *" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={sheetName} onChange={(e) => setSheetName(e.target.value)} placeholder="Sheet Name (optional)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={scale} onChange={(e) => setScale(e.target.value)} placeholder="Scale (e.g. 1:50,000)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={mapSeries} onChange={(e) => setMapSeries(e.target.value)} placeholder="Map Series" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={state} onChange={(e) => setState(e.target.value)} placeholder="State" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required type="url" value={officialUrl} onChange={(e) => setOfficialUrl(e.target.value)} placeholder="Official Source URL *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input value={bboxText} onChange={(e) => setBboxText(e.target.value)} placeholder="Bounding Box: minLon,minLat,maxLon,maxLat (optional)" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input required value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2">
            <Button type="submit" loading={saving}>Save Toposheet</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
