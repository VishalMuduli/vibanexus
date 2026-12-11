'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Download, ExternalLink, Eye, FileText, Search } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { INDIA_STATE_LIST } from '@/lib/india-geography';
import type { GovernmentDocumentRecord, GovernmentSource, PaginationMeta } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';

const DOC_CATEGORIES = [
  { id: 'notifications', name: 'Notifications' },
  { id: 'circulars', name: 'Circulars' },
  { id: 'orders', name: 'Government Orders' },
  { id: 'gazette', name: 'Gazette Publications' },
  { id: 'reports', name: 'Reports & Publications' },
  { id: 'policies_guidelines', name: 'Policies & Guidelines' },
  { id: 'acts_rules', name: 'Acts, Rules & Regulations' },
  { id: 'tenders', name: 'Tenders & Procurement' },
  { id: 'other', name: 'Other Official Documents' },
];

export function GovDocsLibraryClient() {
  const [q, setQ] = useState('');
  const [docCategory, setDocCategory] = useState('');
  const [department, setDepartment] = useState('');
  const [state, setState] = useState('');
  const [language, setLanguage] = useState('');
  const [docYear, setDocYear] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [sortBy, setSortBy] = useState<'updated_at' | 'publication_date' | 'title'>('updated_at');
  const [page, setPage] = useState(1);

  const [docs, setDocs] = useState<GovernmentDocumentRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.listSources(true).then(setSources).catch(() => setSources([]));
  }, []);

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.governmentDocuments.list({
        q: q.trim() || undefined,
        document_category: docCategory || undefined,
        department: department.trim() || undefined,
        state: state || undefined,
        language: language || undefined,
        document_year: docYear.trim() || undefined,
        source_id: sourceId || undefined,
        sort_by: sortBy,
        page,
        page_size: 12,
      });
      setDocs(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query Government Documents.');
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }, [department, docCategory, docYear, language, page, q, sortBy, sourceId, state]);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Government Documents Library' }]} />
      </div>

      <div className="mb-6">
        <h1>Government Documents Library</h1>
        <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
          Discover verified notifications, circulars, government orders, gazettes, reports, and
          official guidelines from Indian government ministries and departments.
        </p>
      </div>

      <div className="mb-5 flex flex-wrap gap-1.5">
        {DOC_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setDocCategory(docCategory === cat.id ? '' : cat.id);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              docCategory === cat.id
                ? 'border-teal bg-teal text-white'
                : 'border-surface-border bg-white text-ink hover:border-teal hover:text-teal-dark'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      <Card className="mb-6 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            fetchDocs();
          }}
          className="space-y-3"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search document title, notification number, subject, or department..."
                className="w-full rounded-md border border-surface-border bg-white py-2 pl-9 pr-3 text-sm focus:border-teal focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search Documents
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="text"
              value={department}
              onChange={(e) => { setDepartment(e.target.value); setPage(1); }}
              placeholder="Department / Ministry"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <select
              value={state}
              onChange={(e) => { setState(e.target.value); setPage(1); }}
              aria-label="State"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All States / Central</option>
              {INDIA_STATE_LIST.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
            <select
              value={language}
              onChange={(e) => { setLanguage(e.target.value); setPage(1); }}
              aria-label="Language"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Languages</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Odia">Odia</option>
            </select>
            <input
              type="text"
              value={docYear}
              onChange={(e) => { setDocYear(e.target.value); setPage(1); }}
              placeholder="Year (e.g. 2026)"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            />
            <select
              value={sourceId}
              onChange={(e) => { setSourceId(e.target.value); setPage(1); }}
              aria-label="Official Source"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="">All Official Sources</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated_at' | 'publication_date' | 'title')}
              aria-label="Sort"
              className="rounded-md border border-surface-border bg-white px-2.5 py-2 text-xs"
            >
              <option value="updated_at">Latest Update</option>
              <option value="publication_date">Publication Date</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </div>
        </form>
      </Card>

      {error ? <div className="mb-6"><ErrorMessage message={error} onRetry={fetchDocs} /></div> : null}

      {loading ? (
        <LoadingSkeleton count={3} />
      ) : docs.length === 0 ? (
        <EmptyState
          title="No verified government documents are currently available"
          description="ViBa Nexus displays only verified official publications. Documents will appear here once verified government sources are connected or authorized records are published."
          action={
            <Link
              href="/admin/government-documents"
              className="inline-flex rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Manage Documents (Admin)
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {docs.map((doc) => {
              const canDownload =
                doc.download_available &&
                Boolean(doc.authorized_download_url) &&
                doc.access_type !== 'restricted';

              return (
                <Card key={doc.document_id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1.5">
                        <StatusBadge variant="navy">{doc.file_format}</StatusBadge>
                        <StatusBadge variant="teal">{doc.document_type}</StatusBadge>
                      </div>
                      <StatusBadge variant={doc.availability_status === 'available' ? 'success' : 'neutral'}>
                        {doc.availability_status}
                      </StatusBadge>
                    </div>
                    <Link href={`/government-documents/${doc.document_id}`} className="mt-3 block">
                      <h3 className="text-base font-semibold text-navy hover:text-teal-dark">{doc.title}</h3>
                    </Link>
                    {doc.document_number ? (
                      <p className="mt-1 font-mono text-[11px] text-teal-dark">Ref: {doc.document_number}</p>
                    ) : null}
                    <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted">{doc.description}</p>
                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="h-3 w-3 text-teal" /> {doc.department || doc.source_agency}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {doc.publication_date || 'N/A'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-surface-border pt-3">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/government-documents/${doc.document_id}`}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                      >
                        <Eye className="h-3.5 w-3.5" /> Details
                      </Link>
                      {canDownload && doc.authorized_download_url ? (
                        <a
                          href={doc.authorized_download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-teal px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-dark"
                        >
                          <Download className="h-3.5 w-3.5" /> Download
                        </a>
                      ) : (
                        <a
                          href={doc.original_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
                        >
                          Official Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.total_pages}
              totalItems={meta.total_items}
              onPageChange={setPage}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
