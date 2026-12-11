'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { UploadCloud } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, FileValidationReport, ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminFileUploadPage() {
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [resourceId, setResourceId] = useState('');
  const [crs, setCrs] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<Array<{ file: ResourceFileRecord; validation_report: FileValidationReport }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.admin
      .listResources({ page_size: 100 })
      .then((res) => {
        setResources(res.items);
        if (res.items[0]) setResourceId(res.items[0].id);
      })
      .catch(() => {});
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resourceId || selectedFiles.length === 0) {
      setError('Select a target resource and at least one file.');
      return;
    }
    setUploading(true);
    setError(null);
    const out: Array<{ file: ResourceFileRecord; validation_report: FileValidationReport }> = [];
    try {
      for (let i = 0; i < selectedFiles.length; i++) {
        const res = await apiClient.adminFiles.upload(
          resourceId,
          selectedFiles[i],
          isPrimary && i === 0,
          crs.trim() || undefined
        );
        out.push(res);
      }
      setResults(out);
      setSelectedFiles([]);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Upload Resource Files</h1>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">
          Back to File Management
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6 text-xs">
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Associate with Catalogue Resource *</label>
              <select
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                required
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="">Select Resource...</option>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Manual CRS Override (Optional)</label>
              <input
                type="text"
                value={crs}
                onChange={(e) => setCrs(e.target.value)}
                placeholder="e.g. EPSG:4326 (leave blank if unknown)"
                className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
              />
            </div>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-surface-border bg-surface-muted p-8 text-center hover:border-teal">
            <UploadCloud className="h-8 w-8 text-teal" />
            <span className="mt-2 font-medium text-navy">
              Click to select files (GeoJSON, Shapefile ZIP, KML/KMZ, GeoPackage, GeoTIFF, PDF, CSV, XLSX)
            </span>
            <span className="mt-1 text-[11px] text-ink-muted">
              {selectedFiles.length > 0
                ? `${selectedFiles.length} file(s) selected: ${selectedFiles.map((f) => f.name).join(', ')}`
                : 'Executable files (.exe, .sh, .bat, .js) are blocked automatically.'}
            </span>
            <input
              type="file"
              multiple
              onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
              className="hidden"
            />
          </label>

          <label className="flex items-center gap-2 text-navy">
            <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
            Mark first uploaded file as primary downloadable asset for this resource
          </label>

          <Button type="submit" disabled={uploading}>
            {uploading ? 'Uploading & Validating...' : 'Upload & Validate'}
          </Button>
        </form>
      </Card>

      {results.length > 0 && (
        <div className="space-y-3">
          {results.map((r) => (
            <Card key={r.file.file_id} className="p-4 text-xs">
              <div className="flex items-center justify-between">
                <Link href={`/admin/files/${r.file.file_id}`} className="font-semibold text-navy hover:text-teal">
                  {r.file.original_filename} ({r.file.detected_format})
                </Link>
                <StatusBadge variant={r.validation_report.is_valid ? 'success' : 'danger'}>
                  {r.validation_report.is_valid ? 'Valid' : 'Invalid'}
                </StatusBadge>
              </div>
              <p className="mt-1 font-mono text-[11px] text-ink-muted">
                SHA-256: {r.file.checksum_sha256} · Storage: {r.file.storage_path}
              </p>
              {r.validation_report.warnings.length > 0 && (
                <p className="mt-1 text-amber-800">{r.validation_report.warnings.join(' ')}</p>
              )}
              {r.validation_report.errors.length > 0 && (
                <p className="mt-1 text-red-700">{r.validation_report.errors.join(' ')}</p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
