'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { CatalogueResource, GovSourceRecord, SourceUrlRecord, SourceVerificationRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminGovernmentSourceDetailPage() {
  const params = useParams<{ source_id: string }>();
  const sourceId = params.source_id;

  const [source, setSource] = useState<GovSourceRecord | null>(null);
  const [urls, setUrls] = useState<SourceUrlRecord[]>([]);
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [verifications, setVerifications] = useState<SourceVerificationRecord[]>([]);
  const [newUrlTitle, setNewUrlTitle] = useState('');
  const [newUrlAddress, setNewUrlAddress] = useState('');
  const [newUrlType, setNewUrlType] = useState('Data Portal');
  const [evidenceNotes, setEvidenceNotes] = useState('Verified official government domain and ownership.');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [src, uList, rList, vList] = await Promise.all([
        apiClient.adminGovSources.getSource(sourceId),
        apiClient.adminGovSources.listUrls(sourceId),
        apiClient.adminGovSources.listResources(sourceId),
        apiClient.adminGovSources.listVerifications(sourceId),
      ]);
      setSource(src);
      setUrls(uList);
      setResources(rList);
      setVerifications(vList);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load source details.');
    }
  }, [sourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.adminGovSources.addUrl(sourceId, {
        title: newUrlTitle.trim(),
        url: newUrlAddress.trim(),
        url_type: newUrlType,
      });
      setNewUrlTitle('');
      setNewUrlAddress('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add URL.');
    }
  };

  const handleReview = async (decision: 'verified' | 'rejected') => {
    setError(null);
    try {
      await apiClient.adminGovSources.reviewSource(sourceId, {
        decision,
        evidence_notes: evidenceNotes,
        rejection_reason: decision === 'rejected' ? evidenceNotes : undefined,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Review requires Super Admin.');
    }
  };

  const handlePublish = async () => {
    setError(null);
    try {
      await apiClient.adminConnectors.publishSource(sourceId);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Publish failed.');
    }
  };

  if (!source) {
    return (
      <div className="space-y-4">
        {error ? <ErrorMessage message={error} onRetry={load} /> : <p className="text-sm text-ink-muted">Loading...</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-navy">{source.source_name}</h1>
            <StatusBadge variant={source.is_published ? 'success' : source.is_verified ? 'teal' : 'neutral'}>
              {source.is_published ? 'Published' : source.status}
            </StatusBadge>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            {source.department_name} · {source.government_level.toUpperCase()}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/admin/government-sources/${sourceId}/edit`}>
            <Button variant="outline" size="sm">Edit Source</Button>
          </Link>
          {source.is_verified && !source.is_published && (
            <Button size="sm" onClick={() => void handlePublish()}>Publish to Directory</Button>
          )}
          <Link href="/admin/government-sources" className="self-center text-xs font-medium text-teal hover:underline">
            Back
          </Link>
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      {/* Verification Review Box */}
      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">Manual Verification Review (Super Admin)</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={evidenceNotes}
            onChange={(e) => setEvidenceNotes(e.target.value)}
            placeholder="Verification evidence or rejection reason..."
            className="flex-1 rounded-md border border-surface-border px-3 py-2"
          />
          <Button size="sm" onClick={() => void handleReview('verified')}>Approve & Verify</Button>
          <Button size="sm" variant="outline" onClick={() => void handleReview('rejected')}>Reject</Button>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Official URLs */}
        <Card className="p-5 text-xs">
          <h2 className="text-sm font-semibold text-navy">Registered Official URLs ({urls.length})</h2>
          <form onSubmit={handleAddUrl} className="mt-3 grid gap-2 sm:grid-cols-3">
            <input
              type="text"
              required
              value={newUrlTitle}
              onChange={(e) => setNewUrlTitle(e.target.value)}
              placeholder="URL Title"
              className="rounded border border-surface-border px-2.5 py-1.5"
            />
            <input
              type="url"
              required
              value={newUrlAddress}
              onChange={(e) => setNewUrlAddress(e.target.value)}
              placeholder="https://..."
              className="rounded border border-surface-border px-2.5 py-1.5"
            />
            <Button type="submit" size="sm">Add URL</Button>
          </form>
          <div className="mt-3 space-y-2">
            {urls.map((u) => (
              <div key={u.url_id} className="flex items-center justify-between rounded border border-surface-border p-2.5">
                <div>
                  <p className="font-medium text-navy">{u.title} ({u.url_type})</p>
                  <a href={u.url} target="_blank" rel="noreferrer" className="text-teal hover:underline">{u.url}</a>
                </div>
                <button
                  type="button"
                  onClick={() => void apiClient.adminGovSources.deleteUrl(sourceId, u.url_id).then(load)}
                  className="text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* Associated Resources & Verification History */}
        <div className="space-y-4">
          <Card className="p-5 text-xs">
            <h2 className="text-sm font-semibold text-navy">Associated Catalogue Resources ({resources.length})</h2>
            {resources.length === 0 ? (
              <p className="mt-2 text-ink-muted">No catalogue resources linked to this source ID yet.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {resources.map((r) => (
                  <Link key={r.id} href={`/admin/resources/${r.id}`} className="block rounded border border-surface-border p-2 hover:border-teal">
                    {r.title} ({r.resource_status})
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 text-xs">
            <h2 className="text-sm font-semibold text-navy">Verification History ({verifications.length})</h2>
            {verifications.length === 0 ? (
              <p className="mt-2 text-ink-muted">No verification decisions recorded yet.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {verifications.map((v) => (
                  <div key={v.verification_id} className="rounded border border-surface-border p-2">
                    <span className="font-semibold text-navy">{v.decision.toUpperCase()}</span> — {v.evidence_notes}
                    <p className="font-mono text-[10px] text-ink-muted">{v.verified_at}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
