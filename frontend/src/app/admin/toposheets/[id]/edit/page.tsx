'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ToposheetRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminEditToposheetPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [sheet, setSheet] = useState<ToposheetRecord | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [scale, setScale] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [licence, setLicence] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.id) return;
    apiClient.admin.toposheets
      .get(params.id)
      .then((res) => {
        setSheet(res);
        setSheetName(res.sheet_name || '');
        setScale(res.scale || '');
        setState(res.state || '');
        setDistrict(res.district || '');
        setLicence(res.licence || '');
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load sheet.'));
  }, [params?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheet) return;
    await apiClient.admin.toposheets.update(sheet.sheet_id, {
      sheet_name: sheetName.trim() || undefined,
      scale: scale.trim() || undefined,
      state: state.trim() || undefined,
      district: district.trim() || undefined,
      licence: licence.trim() || undefined,
    });
    router.push(`/admin/toposheets/${sheet.sheet_id}`);
  };

  if (error) return <ErrorMessage message={error} />;
  if (!sheet) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <Link href={`/admin/toposheets/${sheet.sheet_id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Sheet Detail
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Edit Toposheet {sheet.sheet_number}</h2>
        <form onSubmit={handleSave} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input value={sheetName} onChange={(e) => setSheetName(e.target.value)} placeholder="Sheet Name" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={scale} onChange={(e) => setScale(e.target.value)} placeholder="Scale" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={state} onChange={(e) => setState(e.target.value)} placeholder="State" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2">
            <Button type="submit">Update Metadata</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
