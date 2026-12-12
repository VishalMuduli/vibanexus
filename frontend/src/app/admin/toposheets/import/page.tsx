'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FolderUp, RefreshCw, Trash2, Upload, UploadCloud, XCircle } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, FileValidationReport, ResourceFileRecord, ToposheetImportResult } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface QueuedFile {
  id: string;
  file: File;
  relativePath?: string;
  status: 'pending' | 'uploading' | 'done' | 'error' | 'cancelled';
  error?: string;
  result?: { file: ResourceFileRecord; validation_report: FileValidationReport };
}

export default function AdminImportToposheetsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [indexDrag, setIndexDrag] = useState(false);
  const [result, setResult] = useState<ToposheetImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Universal Toposheet File Upload state
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [resourceId, setResourceId] = useState('');
  const [crs, setCrs] = useState('');
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [fileDrag, setFileDrag] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void apiClient.admin
      .listResources({ page_size: 100 })
      .then((res) => {
        setResources(res.items);
      })
      .catch(() => {});
  }, []);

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

  const addFiles = (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setQueue((prev) => [
      ...prev,
      ...arr.map((f, idx) => ({
        id: `${Date.now()}-${idx}-${f.name}`,
        file: f,
        relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined,
        status: 'pending' as const,
      })),
    ]);
  };

  const uploadSingle = async (item: QueuedFile, primary: boolean) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', error: undefined } : q)));
    try {
      const res = await apiClient.adminFiles.upload(
        resourceId || undefined,
        item.file,
        primary,
        crs.trim() || undefined,
        undefined,
        item.relativePath,
        controller.signal
      );
      setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, status: 'done', result: res } : q)));
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: cancelled ? 'cancelled' : 'error',
                error: cancelled
                  ? 'Upload cancelled.'
                  : err instanceof ApiClientError
                  ? err.message
                  : 'Upload failed.',
              }
            : q
        )
      );
    }
  };

  const handleUploadFiles = async (e: React.FormEvent) => {
    e.preventDefault();
    const pending = queue.filter((q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled');
    if (pending.length === 0) {
      setUploadError('Select at least one file to upload.');
      return;
    }
    setUploading(true);
    setUploadError(null);
    let cursor = 0;
    const concurrency = Math.min(4, pending.length);
    const worker = async () => {
      while (cursor < pending.length) {
        const idx = cursor++;
        await uploadSingle(pending[idx], idx === 0);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    abortRef.current = null;
    setUploading(false);
  };

  return (
    <div className="space-y-6">
      <Link href="/admin/toposheets" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Toposheets
      </Link>

      {/* Section 1: Authorized Toposheet Index Import */}
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Import Authorized Toposheet Index</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Upload a validated CSV, GeoJSON/JSON, KML/KMZ, or ZIP (Shapefile/CSV/GeoJSON) index file. Required fields:{' '}
          <code className="font-mono">sheet_number</code> and <code className="font-mono">official_source_url</code>.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIndexDrag(true);
          }}
          onDragLeave={() => setIndexDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIndexDrag(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) {
              setFile(dropped);
              setResult(null);
            }
          }}
          className={`mt-4 flex flex-wrap items-center gap-3 rounded-lg border-2 border-dashed p-4 ${
            indexDrag ? 'border-teal bg-teal/5' : 'border-surface-border bg-surface-muted/50'
          }`}
        >
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-surface-border bg-white px-4 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-4 w-4 text-teal" />
            <span>{file ? file.name : 'Choose or Drop CSV, GeoJSON, KML/KMZ, or ZIP'}</span>
            <input
              type="file"
              accept=".csv,.geojson,.json,.kml,.kmz,.zip"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setResult(null);
              }}
              className="hidden"
            />
          </label>
          <Button size="sm" variant="outline" disabled={!file} loading={loading} onClick={() => runImport(true)}>
            Preview &amp; Validate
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

      {/* Section 2: Universal Toposheet & GIS File Upload */}
      <Card className="p-6 text-xs">
        <h2 className="text-lg font-bold text-navy">Universal Toposheet &amp; GIS File Upload</h2>
        <p className="mt-1 text-ink-muted">
          Upload PDFs, GeoTIFFs, TIFFs, Images (JPG, PNG, SVG, WEBP, BMP), Shapefile ZIPs/components, KML/KMZ, GeoJSON, GPKG, DEM, or folder batches.
        </p>

        {uploadError ? <p className="mt-3 rounded bg-rose-50 p-3 text-rose-800">{uploadError}</p> : null}

        <form onSubmit={handleUploadFiles} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Target Catalogue Resource (Optional)</label>
              <select
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="">Direct Upload (No Resource Required)</option>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">CRS Override (Optional)</label>
              <input
                type="text"
                value={crs}
                onChange={(e) => setCrs(e.target.value)}
                placeholder="e.g. EPSG:4326"
                className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setFileDrag(true);
            }}
            onDragLeave={() => setFileDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setFileDrag(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center ${
              fileDrag ? 'border-teal bg-teal/5' : 'border-surface-border bg-surface-muted'
            }`}
          >
            <UploadCloud className="h-7 w-7 text-teal" />
            <span className="mt-2 font-medium text-navy">Drag &amp; drop any toposheet or GIS files here</span>
            <div className="mt-3 flex flex-wrap gap-2">
              <label className="cursor-pointer rounded-md bg-navy px-3 py-1.5 font-medium text-white hover:bg-navy-light">
                Select Files
                <input
                  type="file"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) addFiles(e.target.files);
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => folderRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal"
              >
                <FolderUp className="h-3.5 w-3.5 text-teal" /> Select Folder
              </button>
              <input
                ref={folderRef}
                type="file"
                webkitdirectory=""
                multiple
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                }}
                className="hidden"
              />
            </div>
          </div>

          {queue.length > 0 ? (
            <div className="space-y-2 rounded-md border border-surface-border bg-white p-3">
              {queue.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-surface-border px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-navy">{item.relativePath || item.file.name}</p>
                    {item.error ? <p className="text-[11px] text-rose-600">{item.error}</p> : null}
                    {item.result ? (
                      <p className="text-[11px] text-emerald-700">
                        Uploaded {item.result.file.detected_format} ({item.result.file.file_id})
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge variant={item.status === 'done' ? 'success' : item.status === 'error' ? 'warning' : 'navy'}>
                      {item.status}
                    </StatusBadge>
                    {(item.status === 'error' || item.status === 'cancelled') ? (
                      <button
                        type="button"
                        onClick={() => void uploadSingle(item, false)}
                        className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px]"
                      >
                        <RefreshCw className="h-3 w-3" /> Retry
                      </button>
                    ) : null}
                    {item.status !== 'uploading' ? (
                      <button
                        type="button"
                        onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                        className="text-ink-muted hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <Button type="submit" disabled={uploading || queue.length === 0}>
              {uploading ? 'Uploading...' : 'Upload Toposheet Files'}
            </Button>
            {uploading ? (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setUploading(false);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 font-medium text-rose-700"
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel
              </button>
            ) : null}
          </div>
        </form>
      </Card>
    </div>
  );
}
