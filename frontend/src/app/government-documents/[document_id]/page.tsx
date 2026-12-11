'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Bookmark, Download, ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import type { GovernmentDocumentRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function GovernmentDocumentDetailPage() {
  const params = useParams<{ document_id: string }>();
  const { user } = useAuth();
  const [doc, setDoc] = useState<GovernmentDocumentRecord | null>(null);
  const [related, setRelated] = useState<GovernmentDocumentRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!params?.document_id) return;
    apiClient.governmentDocuments
      .get(params.document_id)
      .then((res) => {
        setDoc(res);
        apiClient.governmentDocuments.related(res.document_id).then(setRelated).catch(() => setRelated([]));
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load document.'));
  }, [params?.document_id]);

  if (error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link href="/government-documents" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Government Documents
        </Link>
        <div className="mt-4"><ErrorMessage message={error} /></div>
      </div>
    );
  }

  if (!doc) {
    return <div className="mx-auto max-w-4xl px-4 py-10"><LoadingSkeleton count={1} /></div>;
  }

  const canDownload =
    doc.download_available && Boolean(doc.authorized_download_url) && doc.access_type !== 'restricted';

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '/' },
          { label: 'Government Documents', href: '/government-documents' },
          { label: doc.title },
        ]}
      />

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="navy">{doc.file_format}</StatusBadge>
          <StatusBadge variant="teal">{doc.document_type}</StatusBadge>
          <StatusBadge variant={doc.verification_status === 'verified' ? 'success' : 'warning'}>
            {doc.verification_status}
          </StatusBadge>
          {doc.superseded_by ? <StatusBadge variant="danger">superseded</StatusBadge> : null}
        </div>

        <h1 className="mt-4 text-2xl font-bold text-navy">{doc.title}</h1>
        {doc.document_number ? (
          <p className="mt-1 font-mono text-xs text-teal-dark">Document / Ref No: {doc.document_number}</p>
        ) : null}
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">{doc.description}</p>

        <dl className="mt-6 grid gap-4 border-t border-surface-border pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Issuing Department / Ministry</dt>
            <dd className="mt-1 font-medium text-navy">
              {[doc.department, doc.ministry].filter(Boolean).join(' • ') || doc.source_agency}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Publication & Effective Date</dt>
            <dd className="mt-1 text-ink">
              {doc.publication_date || 'Not available'}
              {doc.effective_date ? ` (Effective: ${doc.effective_date})` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Format, Size & Pages</dt>
            <dd className="mt-1 text-ink">
              {doc.file_format}
              {doc.file_size ? ` • ${doc.file_size}` : ''}
              {doc.page_count ? ` • ${doc.page_count} pages` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase text-ink-muted">Language & Level</dt>
            <dd className="mt-1 text-ink">{doc.language} • {doc.government_level}</dd>
          </div>
        </dl>

        <div className="mt-5 rounded-md border border-surface-border bg-surface-muted p-4 text-xs">
          <p className="flex items-center gap-1.5 font-semibold text-navy">
            <ShieldCheck className="h-4 w-4 text-teal" /> Official Source & Licensing
          </p>
          <p className="mt-1 text-ink-muted"><strong>Source:</strong> {doc.source_agency}</p>
          <p className="mt-0.5 text-ink-muted"><strong>Licence:</strong> {doc.licence}</p>
          {doc.access_restrictions ? (
            <p className="mt-0.5 text-amber-800">{doc.access_restrictions}</p>
          ) : null}
        </div>

        <div className="mt-6 flex flex-wrap gap-2.5 border-t border-surface-border pt-5">
          <a
            href={doc.original_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
          >
            Open Official Source <ExternalLink className="h-4 w-4" />
          </a>

          {canDownload && doc.authorized_download_url ? (
            <a
              href={doc.authorized_download_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-teal px-4 py-2 text-sm font-medium text-white hover:bg-teal-dark"
            >
              <Download className="h-4 w-4" /> Authorized Download
            </a>
          ) : null}

          {user ? (
            <button
              type="button"
              onClick={() => apiClient.users.saveResource(doc.document_id).then(() => setSaved(true))}
              className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-3 py-2 text-sm font-medium text-navy hover:border-teal"
            >
              <Bookmark className="h-4 w-4 text-teal" /> {saved ? 'Saved' : 'Save Document'}
            </button>
          ) : null}
        </div>
      </Card>

      {related.length > 0 ? (
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <FileText className="h-4 w-4 text-teal" /> Related Official Documents
          </h2>
          <ul className="mt-3 divide-y divide-surface-border text-sm">
            {related.map((r) => (
              <li key={r.document_id} className="py-2.5">
                <Link href={`/government-documents/${r.document_id}`} className="font-medium text-navy hover:text-teal-dark">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
