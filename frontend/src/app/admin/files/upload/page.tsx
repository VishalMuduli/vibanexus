'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FolderUp, RefreshCw, Trash2, UploadCloud, XCircle } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, FileValidationReport, ResourceFileRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface QueuedItem {
  id: string;
  file: File;
  relativePath?: string;
  status: 'pending' | 'uploading' | 'done' | 'error' | 'cancelled';
  progress: number;
  error?: string;
  result?: { file: ResourceFileRecord; validation_report: FileValidationReport };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminFileUploadPage() {
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [resourceId, setResourceId] = useState('');
  const [crs, setCrs] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [queue, setQueue] = useState<QueuedItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void apiClient.admin
      .listResources({ page_size: 100 })
      .then((res) => {
        setResources(res.items);
      })
      .catch(() => {});
  }, []);

  const addFilesToQueue = (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setQueue((prev) => [
      ...prev,
      ...arr.map((f, idx) => ({
        id: `${Date.now()}-${idx}-${f.name}`,
        file: f,
        relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined,
        status: 'pending' as const,
        progress: 0,
      })),
    ]);
  };

  const uploadSingle = async (item: QueuedItem, primaryFlag: boolean) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 35, error: undefined } : q))
    );
    try {
      const res = await apiClient.adminFiles.upload(
        resourceId || undefined,
        item.file,
        primaryFlag,
        crs.trim() || undefined,
        undefined,
        item.relativePath,
        controller.signal,
        (pct) => {
          setQueue((prev) => prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q)));
        }
      );
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100, result: res } : q))
      );
    } catch (err) {
      const cancelled = err instanceof DOMException && err.name === 'AbortError';
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: cancelled ? 'cancelled' : 'error',
                progress: 0,
                error: cancelled
                  ? 'Upload cancelled.'
                  : err instanceof ApiClientError
                  ? err.message
                  : 'File upload failed.',
              }
            : q
        )
      );
    }
  };

  const handleUploadAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const pending = queue.filter((q) => q.status === 'pending' || q.status === 'error' || q.status === 'cancelled');
    if (pending.length === 0) {
      setError('Select at least one file to upload.');
      return;
    }
    setUploading(true);
    setError(null);
    let cursor = 0;
    const concurrency = Math.min(4, pending.length);
    const worker = async () => {
      while (cursor < pending.length) {
        const idx = cursor++;
        await uploadSingle(pending[idx], isPrimary && idx === 0);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    abortRef.current = null;
    setUploading(false);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setUploading(false);
  };

  const removeQueueItem = (id: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-navy">Universal Resource File Upload</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Supports Images, GIS Vector/Shapefile ZIPs, Raster/Remote Sensing (GeoTIFF, DEM, JP2, HDF5, NetCDF), Documents, and Archives.
          </p>
        </div>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">
          Back to File Management
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      <Card className="p-6 text-xs">
        <form onSubmit={handleUploadAll} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Associate with Catalogue Resource (Optional)</label>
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
              <label className="mb-1 block font-medium text-navy">Manual CRS Override (Optional)</label>
              <input
                type="text"
                value={crs}
                onChange={(e) => setCrs(e.target.value)}
                placeholder="e.g. EPSG:4326 (auto-extracted when supported)"
                className="w-full rounded-md border border-surface-border px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              addFilesToQueue(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
              dragActive ? 'border-teal bg-teal/5' : 'border-surface-border bg-surface-muted'
            }`}
          >
            <UploadCloud className="h-8 w-8 text-teal" />
            <span className="mt-2 font-medium text-navy">
              Drag &amp; drop files here, or choose files / folder below
            </span>
            <span className="mt-1 text-[11px] text-ink-muted">
              Images (JPG, PNG, TIFF, SVG, WEBP, BMP, GIF), GIS (SHP/SHX/DBF/PRJ/CPG, ZIP, KML/KMZ, GeoJSON, GPKG, GML, GPX, LAS/LAZ),
              Raster (GeoTIFF, DEM, VRT, JP2, HDF5, NetCDF, IMG, ECW), Docs (PDF, DOCX, XLSX, PPTX, CSV, TXT), Archives (ZIP, 7Z, RAR).
            </span>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <label className="cursor-pointer rounded-md bg-navy px-3 py-1.5 font-medium text-white hover:bg-navy-light">
                Select Files
                <input
                  type="file"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) addFilesToQueue(e.target.files);
                  }}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-3 py-1.5 font-medium text-navy hover:border-teal"
              >
                <FolderUp className="h-3.5 w-3.5 text-teal" /> Select Folder
              </button>
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory=""
                multiple
                onChange={(e) => {
                  if (e.target.files) addFilesToQueue(e.target.files);
                }}
                className="hidden"
              />
            </div>
          </div>

          {queue.length > 0 ? (
            <div className="space-y-2 rounded-md border border-surface-border bg-white p-3">
              <p className="font-semibold text-navy">Upload Queue ({queue.length})</p>
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-surface-border px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-navy">
                      {item.relativePath || item.file.name}{' '}
                      <span className="font-normal text-ink-muted">({formatBytes(item.file.size)})</span>
                    </p>
                    {item.status === 'uploading' ? (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-surface-muted">
                        <div className="h-full w-2/3 animate-pulse bg-teal" />
                      </div>
                    ) : null}
                    {item.error ? <p className="mt-1 text-[11px] text-rose-600">{item.error}</p> : null}
                    {item.result ? (
                      <p className="mt-1 text-[11px] text-emerald-700">
                        Stored as {item.result.file.detected_format} ({item.result.file.file_id}) · Validation:{' '}
                        {item.result.validation_report.is_valid ? 'valid' : 'invalid'}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      variant={
                        item.status === 'done'
                          ? 'success'
                          : item.status === 'error' || item.status === 'cancelled'
                          ? 'warning'
                          : 'navy'
                      }
                    >
                      {item.status}
                    </StatusBadge>
                    {(item.status === 'error' || item.status === 'cancelled') ? (
                      <button
                        type="button"
                        onClick={() => void uploadSingle(item, false)}
                        className="inline-flex items-center gap-1 rounded border border-surface-border px-2 py-1 text-[11px] text-navy hover:border-teal"
                      >
                        <RefreshCw className="h-3 w-3" /> Retry
                      </button>
                    ) : null}
                    {item.status !== 'uploading' ? (
                      <button
                        type="button"
                        onClick={() => removeQueueItem(item.id)}
                        aria-label="Remove file"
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

          <label className="flex items-center gap-2 text-navy">
            <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
            Mark first uploaded file as primary resource file
          </label>

          <div className="flex items-center gap-2">
            <Button type="submit" disabled={uploading || queue.length === 0}>
              {uploading ? 'Uploading & Validating...' : 'Upload & Validate Files'}
            </Button>
            {uploading ? (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel Upload
              </button>
            ) : null}
          </div>
        </form>
      </Card>
    </div>
  );
}
