'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ToposheetImportResult } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminImportToposheetsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ToposheetImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const runImport = async (dryRun: boolean) => {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.admin.toposheets.importIndex(file, dryRun);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Toposheets
      </Link>

      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Import Authorized Toposheet Index</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Upload a validated CSV or GeoJSON index file. Required columns/properties: <code className="font-mono">sheet_number</code> and{' '}
          <code className="font-mono">official_source_url</code>. Invalid or duplicate rows are rejected explicitly.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-surface-border bg-surface-muted px-4 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-4 w-4 text-teal" />
            <span>{file ? file.name : 'Choose CSV or GeoJSON'}</span>
            <input
              type="file"
              accept=".csv,.geojson,.json"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setResult(null);
              }}
              className="hidden"
            />
          </label>
          <Button size="sm" variant="outline" disabled={!file} loading={loading} onClick={() => runImport(true)}>
            Preview & Validate
          </Button>
          <Button size="sm" disabled={!file || !result || result.valid_count === 0} loading={loading} onClick={() => runImport(false)}>
            Commit Import
          </Button>
        </div>

        {error ? <p className="mt-4 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}

        {result ? (
          <div className="mt-5 space-y-3 border-t border-surface-border pt-4 text-xs">
            <div className="flex flex-wrap gap-4">
              <span>Total Rows: <strong>{result.total_rows}</strong></span>
              <span className="text-emerald-700">Valid: <strong>{result.valid_count}</strong></span>
              <span className="text-rose-700">Rejected: <strong>{result.rejected_count}</strong></span>
              {!result.dry_run ? (
                <span className="text-teal-dark">Imported: <strong>{result.imported_count}</strong></span>
              ) : null}
            </div>
            {result.errors.length > 0 ? (
              <ul className="max-h-48 overflow-y-auto rounded border border-rose-200 bg-rose-50 p-3 text-rose-800">
                {result.errors.map((e, i) => (
                  <li key={i}>Row {e.row_number} ({e.sheet_number || 'N/A'}): {e.reason}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
