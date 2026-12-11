'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Cpu, Globe, RefreshCw } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovernmentDocumentRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminGovDocDetailPage() {
  const params = useParams<{ id: string }>();
  const [doc, setDoc] = useState<GovernmentDocumentRecord | null>(null);
  const [processMsg, setProcessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params?.id) return;
    apiClient.admin.governmentDocuments
      .get(params.id)
      .then(setDoc)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load document.'));
  }, [params?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!doc) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/admin/government-documents" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Documents
        </Link>
        <Link href={`/admin/government-documents/${doc.document_id}/edit`} className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy">
          Edit Document
        </Link>
      </div>

      {processMsg ? <div className="rounded-md border border-surface-border bg-surface-muted p-3 text-xs text-navy">{processMsg}</div> : null}

      <Card className="p-6">
        <div className="flex flex-wrap gap-2">
          <StatusBadge variant="navy">{doc.file_format}</StatusBadge>
          <StatusBadge variant={doc.verification_status === 'verified' ? 'success' : 'warning'}>
            {doc.verification_status}
          </StatusBadge>
          <StatusBadge variant={doc.resource_status === 'published' ? 'teal' : 'neutral'}>
            {doc.resource_status}
          </StatusBadge>
          <StatusBadge variant="neutral">OCR: {doc.ocr_status}</StatusBadge>
        </div>

        <h2 className="mt-3 text-xl font-bold text-navy">{doc.title}</h2>
        <p className="mt-2 text-sm text-ink-muted">{doc.description}</p>

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-surface-border pt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              apiClient.admin.governmentDocuments
                .verify(doc.document_id, { status: 'verified', notes: 'Verified by admin.' })
                .then(setDoc)
            }
          >
            <CheckCircle2 className="h-4 w-4" /> Mark Verified
          </Button>
          <Button size="sm" variant="outline" onClick={() => apiClient.admin.governmentDocuments.checkAvailability(doc.document_id).then(setDoc)}>
            <RefreshCw className="h-4 w-4" /> Check Availability
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              apiClient.admin.governmentDocuments.process(doc.document_id).then((res) => {
                setProcessMsg(res.message);
                load();
              })
            }
          >
            <Cpu className="h-4 w-4" /> Check OCR / Extraction
          </Button>
          {doc.verification_status === 'verified' && doc.resource_status !== 'published' ? (
            <Button size="sm" onClick={() => apiClient.admin.governmentDocuments.publish(doc.document_id).then(setDoc)}>
              <Globe className="h-4 w-4" /> Publish
            </Button>
          ) : null}
          {doc.resource_status === 'published' ? (
            <Button size="sm" variant="outline" onClick={() => apiClient.admin.governmentDocuments.unpublish(doc.document_id).then(setDoc)}>
              Unpublish
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
