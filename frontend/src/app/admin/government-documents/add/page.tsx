'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function AdminAddGovDocPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [docCategory, setDocCategory] = useState('notifications');
  const [docType, setDocType] = useState('Notification');
  const [docNumber, setDocNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [ministry, setMinistry] = useState('');
  const [pubDate, setPubDate] = useState('');
  const [originalUrl, setOriginalUrl] = useState('');
  const [licence, setLicence] = useState('Licence information not verified.');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.admin.governmentDocuments.create({
        title: title.trim(),
        description: description.trim(),
        document_category: docCategory,
        document_type: docType.trim(),
        document_number: docNumber.trim() || undefined,
        department: department.trim() || undefined,
        ministry: ministry.trim() || undefined,
        publication_date: pubDate.trim() || undefined,
        original_url: originalUrl.trim(),
        licence: licence.trim(),
      });
      router.push(`/admin/government-documents/${created.document_id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create document.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/government-documents" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Government Documents
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Add Government Document Record</h2>
        {error ? <p className="mt-3 rounded bg-rose-50 p-3 text-xs text-rose-800">{error}</p> : null}
        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document Title *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Official Description *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <select value={docCategory} onChange={(e) => setDocCategory(e.target.value)} className="rounded-md border border-surface-border bg-white px-3 py-2 text-sm">
            <option value="notifications">Government Notifications</option>
            <option value="circulars">Government Circulars</option>
            <option value="orders">Government Orders</option>
            <option value="gazette">Gazette Publications</option>
            <option value="reports">Reports and Publications</option>
            <option value="policies_guidelines">Policies and Guidelines</option>
            <option value="acts_rules">Acts, Rules and Regulations</option>
            <option value="tenders">Tender and Procurement</option>
            <option value="other">Other Official Documents</option>
          </select>
          <input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="Document Type (e.g. Circular)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Document / Reference Number" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={pubDate} onChange={(e) => setPubDate(e.target.value)} placeholder="Publication Date (YYYY-MM-DD)" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Department" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input value={ministry} onChange={(e) => setMinistry(e.target.value)} placeholder="Ministry / Parent Authority" className="rounded-md border border-surface-border px-3 py-2 text-sm" />
          <input required type="url" value={originalUrl} onChange={(e) => setOriginalUrl(e.target.value)} placeholder="Official Source URL *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <input required value={licence} onChange={(e) => setLicence(e.target.value)} placeholder="Licence *" className="rounded-md border border-surface-border px-3 py-2 text-sm sm:col-span-2" />
          <div className="sm:col-span-2"><Button type="submit" loading={saving}>Save Document</Button></div>
        </form>
      </Card>
    </div>
  );
}
