'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FolderUp, RefreshCw, Trash2, UploadCloud, XCircle } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATE_LIST } from '@/lib/india-geography';
import type { CatalogueResource, FileValidationReport, GovernmentSource, ResourceFileRecord } from '@/types';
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

function detectLabel(name: string): string {
  const ext = name.includes('.') ? name.split('.').pop()?.toUpperCase() : 'FILE';
  return ext || 'FILE';
}

export default function AdminFileUploadPage() {
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [resourceId, setResourceId] = useState('');
  const [crs, setCrs] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [queue, setQueue] = useState<QueuedItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Post-upload Catalogue Registration state
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCategory, setPubCategory] = useState('gis_data');
  const [pubDept, setPubDept] = useState('');
  const [pubSourceId, setPubSourceId] = useState('');
  const [pubState, setPubState] = useState('');
  const [pubDistrict, setPubDistrict] = useState('');
  const [pubYear, setPubYear] = useState(String(new Date().getFullYear()));
  const [pubLicence, setPubLicence] = useState('Government Open Data / Official Terms');
  const [publishing, setPublishing] = useState(false);
  const [publishedResourceId, setPublishedResourceId] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.admin
      .listResources({ page_size: 100 })
      .then((res) => setResources(res.items))
      .catch(() => {});
    void apiClient
      .listSources()
      .then((list) => {
        setSources(list);
        if (list[0]) {
          setPubSourceId(list[0].id);
          setPubDept(list[0].name);
        }
      })
      .catch(() => {});
  }, []);

  const addFilesToQueue = (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setCompletionBanner(null);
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
    if (!pubTitle && arr[0]) {
      setPubTitle(arr[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
  };

  const uploadSingle = async (item: QueuedItem, primaryFlag: boolean): Promise<boolean> => {
    const controller = new AbortController();
    abortRef.current = controller;
    setQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 1, error: undefined } : q))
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
      return true;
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
      return false;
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
    setCompletionBanner(null);

    let cursor = 0;
    let successCount = 0;
    const concurrency = Math.min(4, pending.length);
    const worker = async () => {
      while (cursor < pending.length) {
        const idx = cursor++;
        const ok = await uploadSingle(pending[idx], isPrimary && idx === 0);
        if (ok) successCount += 1;
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    abortRef.current = null;
    setUploading(false);
    if (successCount > 0) {
      setCompletionBanner(`${successCount} file(s) stored in ViBa Nexus storage and ready for catalogue publication.`);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setUploading(false);
  };

  const uploadedItems = queue.filter((q) => q.status === 'done' && q.result);

  const handleRegisterAndPublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadedItems.length === 0) return;
    setPublishing(true);
    setError(null);
    try {
      const firstFile = uploadedItems[0].result!.file;
      const src = sources.find((s) => s.id === pubSourceId);
      const created = await apiClient.admin.createResource({
        title: pubTitle.trim(),
        description: pubDesc.trim() || `Direct uploaded geospatial resource (${firstFile.original_filename}).`,
        category: pubCategory,
        source_id: pubSourceId || 'src-soi',
        source_agency: src?.name || pubDept || 'ViBa Nexus Official Upload',
        department: pubDept || undefined,
        state: pubState || undefined,
        district: pubDistrict || undefined,
        publication_date: pubYear ? `${pubYear}-01-01` : undefined,
        licence: pubLicence,
        file_format: firstFile.detected_format,
        download_origin: 'official_hosted',
        download_available: true,
        preview_available: ['GEOJSON', 'KML', 'KMZ', 'GEOTIFF', 'PNG', 'JPEG', 'SVG'].includes(
          firstFile.detected_format
        ),
      });

      for (const item of uploadedItems) {
        const fid = item.result!.file.file_id;
        await apiClient.adminFiles.linkResource(fid, created.id);
        await apiClient.adminFiles.verify(fid, 'verified');
      }
      await apiClient.admin.manualVerifyResource(created.id, {
        status: 'verified',
        notes: 'Direct local file upload verified by Admin.',
      });
      await apiClient.admin.publishResource(created.id);
      setPublishedResourceId(created.id);
      setCompletionBanner(`Resource "${created.title}" registered, verified, and published for customer downloads!`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register and publish resource.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-navy">Upload Resource</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Direct local file upload from your computer to ViBa Nexus storage — no external URL or file hosting required.
          </p>
        </div>
        <Link href="/admin/files" className="text-xs font-medium text-teal hover:underline">
          Back to File Management
        </Link>
      </div>

      {error && <ErrorMessage message={error} />}

      {completionBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {completionBanner}
          </span>
          {publishedResourceId ? (
            <Link href={`/resource/${publishedResourceId}`} className="font-semibold text-navy underline">
              View Public Resource
            </Link>
          ) : null}
        </div>
      ) : null}

      <Card className="p-6 text-xs">
        <form onSubmit={handleUploadAll} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Associate with Existing Resource (Optional)</label>
              <select
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="">Direct Upload (Register Catalogue Details After Upload)</option>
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
            <span className="mt-2 font-medium text-navy">Drag and Drop Files Here</span>
            <span className="mt-1 text-[11px] text-ink-muted">
              Supports TIFF, GeoTIFF, JPG, JPEG, PNG, PDF, SHP, ZIP, KML, KMZ, GeoJSON, GPKG, DEM, IMG, CSV, Excel, and more.
            </span>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <label className="cursor-pointer rounded-md bg-navy px-3 py-1.5 font-medium text-white hover:bg-navy-light">
                Browse Files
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
                <FolderUp className="h-3.5 w-3.5 text-teal" /> Upload Folder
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
                      <span className="font-normal text-ink-muted">
                        · {detectLabel(item.file.name)} · {formatBytes(item.file.size)}
                      </span>
                    </p>
                    {item.status === 'uploading' ? (
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded bg-surface-muted">
                          <div className="h-full bg-teal transition-all" style={{ width: `${item.progress}%` }} />
                        </div>
                        <span className="font-mono text-[11px] text-navy">{item.progress}%</span>
                      </div>
                    ) : null}
                    {item.error ? <p className="mt-1 text-[11px] text-rose-600">{item.error}</p> : null}
                    {item.result ? (
                      <p className="mt-1 text-[11px] text-emerald-700">
                        Stored ({item.result.file.detected_format}, {item.result.file.file_id}) · 100%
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
                        <RefreshCw className="h-3 w-3" /> Retry Failed Upload
                      </button>
                    ) : null}
                    {item.status !== 'uploading' ? (
                      <button
                        type="button"
                        onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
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
              {uploading ? 'Uploading & Storing...' : 'Upload to ViBa Nexus Storage'}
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

      {/* After Upload: Register & Publish to Resource Catalogue */}
      {uploadedItems.length > 0 && !resourceId && !publishedResourceId ? (
        <Card className="p-6 text-xs">
          <h2 className="text-base font-bold text-navy">Register &amp; Publish Uploaded File(s) in Catalogue</h2>
          <p className="mt-1 text-ink-muted">
            Enter metadata for your uploaded file(s) so customers can discover, preview, and download them under KYC and subscription limits.
          </p>
          <form onSubmit={handleRegisterAndPublish} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-navy">Resource Title *</label>
              <input
                type="text"
                required
                value={pubTitle}
                onChange={(e) => setPubTitle(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-navy">Description *</label>
              <textarea
                rows={3}
                required
                value={pubDesc}
                onChange={(e) => setPubDesc(e.target.value)}
                placeholder="Describe geographic coverage, scale, and contents..."
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Category</label>
              <select
                value={pubCategory}
                onChange={(e) => setPubCategory(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="gis_data">GIS Data</option>
                <option value="toposheet">Toposheets</option>
                <option value="government_document">Government Documents</option>
                <option value="satellite_data">Satellite Data</option>
                <option value="dem">Digital Elevation Models</option>
                <option value="administrative_boundaries">Administrative Boundaries</option>
                <option value="forest_land_use">Forest &amp; Land Use</option>
                <option value="water_resources">Water Resources</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Government Source / Department</label>
              <select
                value={pubSourceId}
                onChange={(e) => {
                  setPubSourceId(e.target.value);
                  const found = sources.find((s) => s.id === e.target.value);
                  if (found) setPubDept(found.name);
                }}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">State (Optional)</label>
              <select
                value={pubState}
                onChange={(e) => setPubState(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              >
                <option value="">All India / Unspecified</option>
                {INDIA_STATE_LIST.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">District (Optional)</label>
              <input
                type="text"
                value={pubDistrict}
                onChange={(e) => setPubDistrict(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Publication Year</label>
              <input
                type="number"
                value={pubYear}
                onChange={(e) => setPubYear(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Licence</label>
              <input
                type="text"
                value={pubLicence}
                onChange={(e) => setPubLicence(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={publishing}>
                {publishing ? 'Publishing...' : 'Register, Verify & Publish Resource'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
