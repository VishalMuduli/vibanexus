'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { SatelliteImportResult } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminImportSatellitePage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<SatelliteImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const runImport = async (dryRun: boolean) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.admin.satelliteData.importMetadata(file, dryRun);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/satellite-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Satellite Data
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Import Authorized Satellite Metadata</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Upload a validated CSV, JSON, or GeoJSON footprint file (<code className="font-mono">title</code> and <code className="font-mono">official_source_url</code> required).
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-surface-border bg-surface-muted px-4 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-4 w-4 text-teal" />
            <span>{file ? file.name : 'Choose CSV, JSON, or GeoJSON'}</span>
            <input type="file" accept=".csv,.json,.geojson" onChange={(e) => { setFile(e.target.files?.[0] || null); setResult(null); }} className="hidden" />
          </label>
          <Button size="sm" variant="outline" disabled={!file} loading={loading} onClick={() => runImport(true)}>Preview & Validate</Button>
          <Button size="sm" disabled={!file || !result || result.valid_count === 0} loading={loading} onClick={() => runImport(false)}>Commit Import</Button>
        </div>

        {error ? <p className="mt-4 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        {result ? (
          <div className="mt-5 border-t border-surface-border pt-4 text-xs">
            Total: <strong>{result.total_rows}</strong> | Valid: <strong className="text-emerald-700">{result.valid_count}</strong> | Rejected: <strong className="text-rose-700">{result.rejected_count}</strong>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
