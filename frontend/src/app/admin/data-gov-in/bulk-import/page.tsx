'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { DataGovInBulkImportResult } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function BulkImportDataGovInPage() {
  const [file, setFile] = useState<File | null>(null);
  const [dryRun, setDryRun] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DataGovInBulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Select a structured JSON metadata array file first.');
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>[];
      if (!Array.isArray(parsed)) {
        throw new Error('Metadata JSON must be an array of dataset objects.');
      }
      const res = await apiClient.adminDataGovIn.bulkImport({
        filename: file.name,
        rows: parsed,
        dry_run: dryRun,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : (err instanceof Error ? err.message : 'Bulk import failed.'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Bulk Dataset Metadata Registration</h1>
        <Link href="/admin/data-gov-in" className="text-xs font-medium text-teal hover:underline">
          Back to Data.gov.in Admin
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <p className="text-ink-muted">
            Upload a JSON array of Data.gov.in metadata objects containing <code>title</code>,{' '}
            <code>official_dataset_url</code>, and <code>publishing_department</code>. External URLs are never fetched automatically.
          </p>
          <input
            type="file"
            accept=".json"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="w-full rounded-md border border-surface-border p-2"
          />
          <label className="flex items-center gap-2 text-navy">
            <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
            Dry Run (validate rows without creating Draft records)
          </label>
          <Button type="submit" disabled={running}>
            {running ? 'Processing...' : dryRun ? 'Validate Metadata File' : 'Confirm & Import Drafts'}
          </Button>
        </form>
      </Card>

      {result && (
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">
            {result.dry_run ? 'Validation Preview' : 'Import Completed'}
          </h2>
          <p className="mt-2">
            Total: <strong>{result.total_rows}</strong> · Valid: <strong className="text-teal">{result.valid_count}</strong> · Imported:{' '}
            <strong>{result.imported_count}</strong> · Rejected: <strong className="text-red-700">{result.rejected_count}</strong>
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
