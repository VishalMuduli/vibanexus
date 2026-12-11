'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { BoundaryImportResult } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function ImportBoundariesPage() {
  const [level, setLevel] = useState('district');
  const [stateName, setStateName] = useState('');
  const [nameField, setNameField] = useState('name');
  const [codeField, setCodeField] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<BoundaryImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Select a GeoJSON FeatureCollection file first.');
      return;
    }
    setImporting(true);
    setError(null);
    setResult(null);
    try {
      const text = await file.text();
      const geojson = JSON.parse(text) as Record<string, unknown>;
      const res = await apiClient.admin.boundaries.importBatch({
        level,
        state_name: stateName.trim() || undefined,
        name_field: nameField.trim() || 'name',
        code_field: codeField.trim() || undefined,
        source_name: sourceName.trim() || undefined,
        source_url: sourceUrl.trim() || undefined,
        geojson,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Import failed. Verify GeoJSON FeatureCollection structure.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Import Official GeoJSON Boundaries</h1>
        <Link href="/admin/administrative-boundaries" className="text-xs font-medium text-teal hover:underline">
          Back to Boundaries
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6">
        <form onSubmit={handleImport} className="space-y-4 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Target Level *</label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="state">State</option>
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
              <label className="mb-1 block font-medium text-navy">State Name (Optional Default)</label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">GeoJSON Property for Name</label>
              <input
                type="text"
                value={nameField}
                onChange={(e) => setNameField(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">GeoJSON Property for Official Code</label>
              <input
                type="text"
                value={codeField}
                onChange={(e) => setCodeField(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Source Organization</label>
              <input
                type="text"
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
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
            <label className="mb-1 block font-medium text-navy">GeoJSON FeatureCollection File (.geojson / .json)</label>
            <input
              type="file"
              accept=".geojson,.json"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-md border border-surface-border p-2"
            />
          </div>

          <Button type="submit" disabled={importing}>
            {importing ? 'Importing & Validating...' : 'Import Draft Boundaries'}
          </Button>
        </form>
      </Card>

      {result && (
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">Import Summary</h2>
          <p className="mt-2">
            Imported: <strong className="text-teal">{result.imported_count}</strong> · Skipped:{' '}
            <strong>{result.skipped_count}</strong> · Errors: <strong>{result.error_count}</strong>
          </p>
          {result.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-red-700">
              {result.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
