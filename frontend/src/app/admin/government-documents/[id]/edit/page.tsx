'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovernmentDocumentRecord } from '@/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminEditGovDocPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<GovernmentDocumentRecord | null>(null);
  const [title, setTitle] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [licence, setLicence] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!params?.id) return;
    apiClient.admin.governmentDocuments
      .get(params.id)
      .then((res) => {
        setDoc(res);
        setTitle(res.title);
        setDocNumber(res.document_number || '');
        setLicence(res.licence);
      })
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Unable to load document.'));
  }, [params?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doc) return;
    await apiClient.admin.governmentDocuments.update(doc.document_id, {
      title: title.trim(),
      document_number: docNumber.trim() || undefined,
      licence: licence.trim(),
    });
    router.push(`/admin/government-documents/${doc.document_id}`);
  };

  if (error) return <ErrorMessage message={error} />;
  if (!doc) return <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />;

  return (
    <div className="space-y-4">
      <Link href={`/admin/government-documents/${doc.document_id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Document Detail
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Edit Government Document</h2>
        <form onSubmit={handleSave} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Document / Ref Number" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <div className="sm:col-span-2"><Button type="submit">Update Document</Button></div>
        </form>
      </Card>
    </div>
  );
}
