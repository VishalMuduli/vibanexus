'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function EditGovernmentSourcePage() {
  const params = useParams<{ source_id: string }>();
  const router = useRouter();
  const sourceId = params.source_id;

  const [sourceName, setSourceName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [officialWebsite, setOfficialWebsite] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [description, setDescription] = useState('');
  const [licence, setLicence] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await apiClient.adminGovSources.getSource(sourceId);
      setSourceName(s.source_name);
      setDepartmentName(s.department_name);
      setOfficialWebsite(s.official_website);
      setSourceUrl(s.source_url);
      setDescription(s.description || '');
      setLicence(s.licence || '');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load source.');
    }
  }, [sourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.adminGovSources.updateSource(sourceId, {
        source_name: sourceName.trim(),
        department_name: departmentName.trim(),
        official_website: officialWebsite.trim(),
        source_url: sourceUrl.trim(),
        description: description.trim() || undefined,
        licence: licence.trim() || undefined,
      });
      router.push(`/admin/government-sources/${sourceId}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Edit Government Source</h1>
        <Link href={`/admin/government-sources/${sourceId}`} className="text-xs font-medium text-teal hover:underline">
          Back to Source
        </Link>
      </div>
      {error && <ErrorMessage message={error} />}
      <Card className="p-6">
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Source Name *</label>
              <input type="text" required value={sourceName} onChange={(e) => setSourceName(e.target.value)} className="w-full rounded-md border border-surface-border px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Department *</label>
              <input type="text" required value={departmentName} onChange={(e) => setDepartmentName(e.target.value)} className="w-full rounded-md border border-surface-border px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Website *</label>
              <input type="url" required value={officialWebsite} onChange={(e) => setOfficialWebsite(e.target.value)} className="w-full rounded-md border border-surface-border px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Source Portal URL *</label>
              <input type="url" required value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className="w-full rounded-md border border-surface-border px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-navy">Licence</label>
            <input type="text" value={licence} onChange={(e) => setLicence(e.target.value)} className="w-full rounded-md border border-surface-border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-medium text-navy">Description</label>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-md border border-surface-border p-3" />
          </div>
          <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
        </form>
      </Card>
    </div>
  );
}
