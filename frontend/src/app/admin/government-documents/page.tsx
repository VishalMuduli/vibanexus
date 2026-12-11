'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Globe, Plus, RefreshCw, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovernmentDocumentRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminGovernmentDocumentsPage() {
  const [docs, setDocs] = useState<GovernmentDocumentRecord[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    apiClient.admin.governmentDocuments
      .list(q.trim() || undefined)
      .then((res) => setDocs(res.items))
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load documents.'));
  }, [q]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search document title, ref number..."
          className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm sm:w-72"
        />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/government-documents/sources" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Globe className="h-3.5 w-3.5 text-teal" /> Sources
          </Link>
          <Link href="/admin/government-documents/connectors" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <RefreshCw className="h-3.5 w-3.5 text-teal" /> Connectors
          </Link>
          <Link href="/admin/government-documents/import" className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:border-teal">
            <Upload className="h-3.5 w-3.5 text-teal" /> Import
          </Link>
          <Link href="/admin/government-documents/add" className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light">
            <Plus className="h-3.5 w-3.5" /> Add Document
          </Link>
        </div>
      </div>

      {error ? <ErrorMessage message={error} onRetry={load} /> : null}

      <DataTable
        data={docs}
        rowKey={(d) => d.document_id}
        emptyMessage="No government documents registered yet."
        columns={[
          {
            key: 'title',
            header: 'Document',
            render: (d) => (
              <Link href={`/admin/government-documents/${d.document_id}`} className="font-semibold text-navy hover:text-teal-dark">
                {d.title}
              </Link>
            ),
          },
          { key: 'ref', header: 'Ref No.', render: (d) => d.document_number || 'N/A' },
          { key: 'dept', header: 'Department', render: (d) => d.department || d.source_agency },
          {
            key: 'ver',
            header: 'Verification',
            render: (d) => (
              <StatusBadge variant={d.verification_status === 'verified' ? 'success' : 'warning'}>
                {d.verification_status}
              </StatusBadge>
            ),
          },
          {
            key: 'pub',
            header: 'Workflow',
            render: (d) => (
              <StatusBadge variant={d.resource_status === 'published' ? 'teal' : 'neutral'}>
                {d.resource_status}
              </StatusBadge>
            ),
          },
          {
            key: 'edit',
            header: 'Actions',
            render: (d) => (
              <Link href={`/admin/government-documents/${d.document_id}/edit`} className="text-xs font-medium text-teal-dark hover:underline">
                Edit
              </Link>
            ),
          },
        ]}
      />
    </div>
  );
}
