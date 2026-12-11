'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminFileEditPage() {
  const params = useParams<{ file_id: string }>();
  const router = useRouter();
  const fileId = params.file_id;

  const [crs, setCrs] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const f = await apiClient.adminFiles.get(fileId);
      setCrs(f.crs || '');
      setIsPrimary(f.is_primary);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load file.');
    }
  }, [fileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.adminFiles.update(fileId, { crs: crs.trim() || null, is_primary: isPrimary });
      router.push(`/admin/files/${fileId}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Edit File Metadata</h1>
        <Link href={`/admin/files/${fileId}`} className="text-xs font-medium text-teal hover:underline">Back</Link>
      </div>
      {error && <ErrorMessage message={error} />}
      <Card className="p-6 text-xs">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block font-medium text-navy">Coordinate Reference System (CRS)</label>
            <input
              type="text"
              value={crs}
              onChange={(e) => setCrs(e.target.value)}
              placeholder="e.g. EPSG:4326"
              className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
            />
          </div>
          <label className="flex items-center gap-2 text-navy">
            <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
            Primary downloadable file for associated resource
          </label>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
        </form>
      </Card>
    </div>
  );
}
