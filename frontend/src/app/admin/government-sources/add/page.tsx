'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AddGovernmentSourcePage() {
  const router = useRouter();
  const [sourceName, setSourceName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [governmentLevel, setGovernmentLevel] = useState('central');
  const [stateName, setStateName] = useState('');
  const [officialWebsite, setOfficialWebsite] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [category, setCategory] = useState('Survey and Mapping');
  const [description, setDescription] = useState('');
  const [licence, setLicence] = useState('');
  const [attribution, setAttribution] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.adminConnectors.createSource({
        source_name: sourceName.trim(),
        department_name: departmentName.trim(),
        government_level: governmentLevel,
        state: stateName.trim() || undefined,
        official_website: officialWebsite.trim(),
        source_url: sourceUrl.trim(),
        category,
        description: description.trim() || undefined,
        licence: licence.trim() || undefined,
        attribution: attribution.trim() || undefined,
      });
      router.push(`/admin/government-sources/${created.source_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register government source.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Register Government Source</h1>
        <Link href="/admin/government-sources" className="text-xs font-medium text-teal hover:underline">
          Back to Government Sources
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Source Title *</label>
              <input
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Department / Organization *</label>
              <input
                type="text"
                required
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Government Level *</label>
              <select
                value={governmentLevel}
                onChange={(e) => setGovernmentLevel(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="central">Central Government</option>
                <option value="state">State Government</option>
                <option value="district">District Administration</option>
                <option value="local">Local</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State / UT (Optional)</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Official Website URL *</label>
              <input
                type="url"
                required
                value={officialWebsite}
                onChange={(e) => setOfficialWebsite(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Data / Resource Portal URL *</label>
              <input
                type="url"
                required
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Source Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Licence / Usage Terms</label>
              <input
                type="text"
                value={licence}
                onChange={(e) => setLicence(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Attribution</label>
            <input
              type="text"
              value={attribution}
              onChange={(e) => setAttribution(e.target.value)}
              className="w-full rounded-md border border-surface-border px-3 py-2"
            />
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

          <Button type="submit" disabled={saving}>
            {saving ? 'Registering...' : 'Save Draft Government Source'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
