'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, RotateCcw, Save, Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiClientError, type ResourceSeoRecordItem } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

export default function AdminResourceSeoEditorPage() {
  const params = useParams<{ id: string }>();
  const resourceId = params?.id;
  const { user } = useAuth();

  const [seo, setSeo] = useState<ResourceSeoRecordItem | null>(null);
  const [secondaryText, setSecondaryText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSeo = useCallback(async () => {
    if (!resourceId) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const data = await apiClient.adminSeo.getResourceSeo(resourceId, token);
      setSeo(data);
      setSecondaryText((data.secondary_keywords || []).join(', '));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load resource SEO settings.');
    } finally {
      setLoading(false);
    }
  }, [resourceId, user]);

  useEffect(() => {
    void loadSeo();
  }, [loadSeo]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resourceId || !seo) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const keywords = secondaryText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const updated = await apiClient.adminSeo.updateResourceSeo(
        resourceId,
        {
          seo_title: seo.seo_title,
          meta_description: seo.meta_description,
          slug: seo.slug,
          focus_keyword: seo.focus_keyword || null,
          secondary_keywords: keywords,
          social_title: seo.social_title || null,
          social_description: seo.social_description || null,
          social_image: seo.social_image || null,
          canonical_url: seo.canonical_url,
          indexing_enabled: seo.indexing_enabled,
          follow_links: seo.follow_links,
          seo_status: seo.seo_status,
        },
        token
      );
      setSeo(updated);
      setSecondaryText((updated.secondary_keywords || []).join(', '));
      setNotice('Resource SEO metadata saved. Any slug change automatically created a 301 redirect.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save resource SEO metadata.');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggest = async () => {
    if (!resourceId) return;
    setSuggesting(true);
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const suggested = await apiClient.adminSeo.suggestResourceSeo(resourceId, token);
      setSeo(suggested);
      setSecondaryText((suggested.secondary_keywords || []).join(', '));
      setNotice('Generated SEO suggestions from actual resource metadata. Review and click Save to persist.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate suggestions.');
    } finally {
      setSuggesting(false);
    }
  };

  const handleReset = async () => {
    if (!resourceId) return;
    setResetting(true);
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const reset = await apiClient.adminSeo.resetResourceSeo(resourceId, token);
      setSeo(reset);
      setSecondaryText((reset.secondary_keywords || []).join(', '));
      setNotice('Reset SEO metadata to defaults.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to reset SEO metadata.');
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton count={3} />
      </div>
    );
  }

  if (!seo) {
    return (
      <div className="space-y-4">
        <Link href="/admin/seo" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to SEO Management
        </Link>
        <ErrorMessage message={error || 'Resource SEO record not found.'} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/admin/seo" className="inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to SEO &amp; Public Discovery
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-navy">Edit Resource SEO</h1>
          <p className="text-xs text-ink-muted">Resource ID: {seo.resource_id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSuggest}
            disabled={suggesting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:bg-surface-alt disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#0095FF]" />
            {suggesting ? 'Generating...' : 'Suggest from Metadata'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs font-medium text-ink-muted hover:bg-surface-alt disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? 'Resetting...' : 'Reset to Defaults'}
          </button>
        </div>
      </div>

      {error ? <ErrorMessage message={error} /> : null}
      {notice ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-navy">SEO Title</label>
                <span className="text-[11px] text-ink-muted">{seo.seo_title.length} / 160</span>
              </div>
              <input
                type="text"
                maxLength={160}
                value={seo.seo_title}
                onChange={(e) => setSeo({ ...seo, seo_title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-navy">Meta Description</label>
                <span className="text-[11px] text-ink-muted">{seo.meta_description.length} / 320</span>
              </div>
              <textarea
                rows={3}
                maxLength={320}
                value={seo.meta_description}
                onChange={(e) => setSeo({ ...seo, meta_description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-navy">URL Slug</label>
                <input
                  type="text"
                  maxLength={160}
                  value={seo.slug}
                  onChange={(e) => setSeo({ ...seo, slug: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 font-mono text-xs text-ink focus:border-[#0095FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy">Canonical URL</label>
                <input
                  type="text"
                  maxLength={500}
                  value={seo.canonical_url}
                  onChange={(e) => setSeo({ ...seo, canonical_url: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-xs text-ink focus:border-[#0095FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-navy">Focus Keyword</label>
                <input
                  type="text"
                  maxLength={80}
                  value={seo.focus_keyword || ''}
                  onChange={(e) => setSeo({ ...seo, focus_keyword: e.target.value || null })}
                  className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-navy">Secondary Keywords (comma-separated)</label>
                <input
                  type="text"
                  value={secondaryText}
                  onChange={(e) => setSecondaryText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-surface-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Social Sharing (Open Graph)</h3>
              <div className="mt-3 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-navy">Social Title</label>
                  <input
                    type="text"
                    maxLength={160}
                    value={seo.social_title || ''}
                    onChange={(e) => setSeo({ ...seo, social_title: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy">Social Description</label>
                  <textarea
                    rows={2}
                    maxLength={320}
                    value={seo.social_description || ''}
                    onChange={(e) => setSeo({ ...seo, social_description: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy">Social Image URL</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={seo.social_image || ''}
                    onChange={(e) => setSeo({ ...seo, social_image: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-xs text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 border-t border-surface-border pt-4">
              <label className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={seo.indexing_enabled}
                  onChange={(e) => setSeo({ ...seo, indexing_enabled: e.target.checked })}
                  className="rounded border-surface-border text-[#0095FF]"
                />
                Allow Search Engine Indexing (index)
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={seo.follow_links}
                  onChange={(e) => setSeo({ ...seo, follow_links: e.target.checked })}
                  className="rounded border-surface-border text-[#0095FF]"
                />
                Allow Link Following (follow)
              </label>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095FF] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0066FF] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save SEO Settings'}
              </button>
            </div>
          </form>
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Google Search Preview</h3>
            <div className="mt-3 rounded-lg border border-surface-border bg-white p-4">
              <p className="truncate text-[11px] text-emerald-700">
                {seo.canonical_url || `https://vibanexus.vercel.app/resource/${seo.resource_id}`}
              </p>
              <p className="mt-0.5 line-clamp-1 text-base font-medium text-[#1a0dab]">
                {seo.seo_title || 'Untitled Resource | ViBa Nexus'}
              </p>
              <p className="mt-1 line-clamp-3 text-xs text-[#4d5156]">
                {seo.meta_description || 'No meta description set yet.'}
              </p>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Social Share Preview</h3>
            <div className="mt-3 overflow-hidden rounded-lg border border-surface-border bg-surface-alt">
              <div className="p-4">
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">vibanexus.vercel.app</p>
                <p className="mt-1 line-clamp-1 text-sm font-semibold text-navy">
                  {seo.social_title || seo.seo_title || 'ViBa Nexus Resource'}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                  {seo.social_description || seo.meta_description || 'Geospatial resource on ViBa Nexus.'}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
