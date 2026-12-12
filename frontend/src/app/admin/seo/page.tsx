'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Link2,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  apiClient,
  ApiClientError,
  type ResourceSeoRecordItem,
  type SeoSettingsConfigItem,
} from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

interface SeoOverview {
  total_published_public_resources: number;
  resources_with_seo_titles: number;
  resources_with_descriptions: number;
  resources_missing_descriptions: number;
  duplicate_titles: number;
  duplicate_descriptions: number;
  missing_canonical_urls: number;
  excluded_from_indexing: number;
  included_in_sitemap: number;
  broken_internal_links: number;
  search_console_status: string;
  bing_webmaster_status: string;
}

interface AdminSeoResourceRow {
  resource_id: string;
  title: string;
  resource_status: string;
  seo: ResourceSeoRecordItem;
}

interface RedirectRow {
  redirect_id: string;
  old_path: string;
  new_path: string;
  redirect_type: number;
  resource_id?: string | null;
  created_by: string;
  created_at: string;
  active: boolean;
}

interface ValidationReport {
  report_id: string;
  checked_at: string;
  checked_by: string;
  total_checked: number;
  issues_count: number;
  issues: Array<{ resource_id?: string; type: string; detail: string }>;
}

export default function AdminSeoPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<SeoOverview | null>(null);
  const [resources, setResources] = useState<AdminSeoResourceRow[]>([]);
  const [settings, setSettings] = useState<SeoSettingsConfigItem | null>(null);
  const [redirects, setRedirects] = useState<RedirectRow[]>([]);
  const [validation, setValidation] = useState<ValidationReport | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [savingSettings, setSavingSettings] = useState(false);
  const [validating, setValidating] = useState(false);
  const [creatingRedirect, setCreatingRedirect] = useState(false);

  const [newOldPath, setNewOldPath] = useState('');
  const [newNewPath, setNewNewPath] = useState('');
  const [newRedirectType, setNewRedirectType] = useState<number>(301);
  const [searchTerm, setSearchTerm] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [ov, resList, cfg, redirs, val] = await Promise.all([
        apiClient.adminSeo.getOverview(token) as unknown as Promise<SeoOverview>,
        apiClient.adminSeo.listResources(token) as unknown as Promise<AdminSeoResourceRow[]>,
        apiClient.adminSeo.getSettings(token),
        apiClient.adminSeo.listRedirects(token) as unknown as Promise<RedirectRow[]>,
        apiClient.adminSeo.getValidation(token) as unknown as Promise<ValidationReport | null>,
      ]);
      setOverview(ov);
      setResources(resList);
      setSettings(cfg);
      setRedirects(redirs);
      setValidation(val);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load SEO management data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setNotice(null);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const updated = await apiClient.adminSeo.updateSettings(settings, token);
      setSettings(updated);
      setNotice('SEO settings saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save SEO settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunValidation = async () => {
    setValidating(true);
    setNotice(null);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const report = (await apiClient.adminSeo.runValidation(token)) as unknown as ValidationReport;
      setValidation(report);
      const ov = (await apiClient.adminSeo.getOverview(token)) as unknown as SeoOverview;
      setOverview(ov);
      setNotice(`Validation complete: checked ${report.total_checked} resources, found ${report.issues_count} issues.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Validation failed.');
    } finally {
      setValidating(false);
    }
  };

  const handleCreateRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOldPath.trim() || !newNewPath.trim()) return;
    setCreatingRedirect(true);
    setNotice(null);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.adminSeo.createRedirect(
        { old_path: newOldPath.trim(), new_path: newNewPath.trim(), redirect_type: newRedirectType },
        token
      );
      setNewOldPath('');
      setNewNewPath('');
      const updatedRedirects = (await apiClient.adminSeo.listRedirects(token)) as RedirectRow[];
      setRedirects(updatedRedirects);
      setNotice('Redirect created.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create redirect.');
    } finally {
      setCreatingRedirect(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton count={4} />
      </div>
    );
  }

  const filteredResources = resources.filter((row) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      row.title.toLowerCase().includes(q) ||
      row.resource_id.toLowerCase().includes(q) ||
      (row.seo.seo_title || '').toLowerCase().includes(q) ||
      (row.seo.slug || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">SEO &amp; Public Discovery</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Manage search indexing, canonical URLs, XML sitemap visibility, redirects, and resource metadata.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/sitemap.xml"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:bg-surface-alt"
          >
            <ExternalLink className="h-3.5 w-3.5" /> View sitemap.xml
          </Link>
          <Link
            href="/robots.txt"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-2 text-xs font-medium text-navy hover:bg-surface-alt"
          >
            <ExternalLink className="h-3.5 w-3.5" /> View robots.txt
          </Link>
          <button
            type="button"
            onClick={handleRunValidation}
            disabled={validating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095FF] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0066FF] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${validating ? 'animate-spin' : ''}`} />
            {validating ? 'Validating...' : 'Run SEO Validation'}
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

      {overview ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Published Public Resources</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.total_published_public_resources}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {overview.included_in_sitemap} included in sitemap &bull; {overview.excluded_from_indexing} noindex
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Metadata Coverage</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.resources_with_seo_titles}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {overview.resources_with_descriptions} with descriptions &bull; {overview.resources_missing_descriptions} missing
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Technical Health Issues</p>
            <p className="mt-1 text-2xl font-bold text-navy">{overview.broken_internal_links}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {overview.duplicate_titles} dup titles &bull; {overview.missing_canonical_urls} missing canonical
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-ink-muted">Webmaster Integrations</p>
            <div className="mt-2 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Google Search Console:</span>
                <span className="font-semibold text-amber-700">
                  {settings?.google_verification_token ? 'Token Configured (Stats Not Connected)' : 'Not Connected'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Bing Webmaster:</span>
                <span className="font-semibold text-amber-700">
                  {settings?.bing_verification_token ? 'Token Configured (Stats Not Connected)' : 'Not Connected'}
                </span>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {settings ? (
          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
              <Settings className="h-4 w-4 text-teal" /> Global SEO &amp; Verification Settings
            </h2>
            <form onSubmit={handleSaveSettings} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-navy">Production Base URL</label>
                  <input
                    type="text"
                    value={settings.production_base_url}
                    onChange={(e) => setSettings({ ...settings, production_base_url: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy">Default Title Template</label>
                  <input
                    type="text"
                    value={settings.default_title_template}
                    onChange={(e) => setSettings({ ...settings, default_title_template: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-navy">Default Meta Description</label>
                <textarea
                  rows={2}
                  value={settings.default_description}
                  onChange={(e) => setSettings({ ...settings, default_description: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-navy">Google Search Console Verification Token</label>
                  <input
                    type="text"
                    placeholder="google-site-verification token"
                    value={settings.google_verification_token || ''}
                    onChange={(e) => setSettings({ ...settings, google_verification_token: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy">Bing Webmaster Verification Token</label>
                  <input
                    type="text"
                    placeholder="msvalidate.01 token"
                    value={settings.bing_verification_token || ''}
                    onChange={(e) => setSettings({ ...settings, bing_verification_token: e.target.value || null })}
                    className="mt-1 w-full rounded-lg border border-surface-border px-3 py-2 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-6 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={settings.sitemap_enabled}
                    onChange={(e) => setSettings({ ...settings, sitemap_enabled: e.target.checked })}
                    className="rounded border-surface-border text-[#0095FF]"
                  />
                  Enable XML Sitemap
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={settings.canonical_enabled}
                    onChange={(e) => setSettings({ ...settings, canonical_enabled: e.target.checked })}
                    className="rounded border-surface-border text-[#0095FF]"
                  />
                  Enable Canonical URLs
                </label>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0066FF] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingSettings ? 'Saving...' : 'Save Global SEO Settings'}
              </button>
            </form>
          </Card>
        ) : null}

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <ShieldAlert className="h-4 w-4 text-teal" /> Latest Validation Report
          </h2>
          {validation ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-alt px-3 py-2 text-xs">
                <span className="text-ink-muted">
                  Checked {validation.total_checked} resources at {new Date(validation.checked_at).toLocaleString('en-IN')}
                </span>
                <span className={`font-semibold ${validation.issues_count > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {validation.issues_count} issue{validation.issues_count === 1 ? '' : 's'}
                </span>
              </div>
              {validation.issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>All checked published resources have valid SEO titles, meta descriptions, canonical URLs, and redirects.</span>
                </div>
              ) : (
                <div className="max-h-60 divide-y divide-surface-border overflow-y-auto rounded-lg border border-surface-border">
                  {validation.issues.map((issue, idx) => (
                    <div key={`${issue.type}-${idx}`} className="flex items-start gap-2.5 p-3 text-xs">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <div>
                        <p className="font-semibold text-navy">{issue.type}</p>
                        <p className="text-ink-muted">{issue.detail}</p>
                        {issue.resource_id ? (
                          <Link
                            href={`/admin/resources/${issue.resource_id}/seo`}
                            className="mt-1 inline-block font-medium text-[#0095FF] hover:underline"
                          >
                            Fix resource SEO &rarr;
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">
              No SEO validation report has been run yet. Click &ldquo;Run SEO Validation&rdquo; above to inspect canonical URLs, missing metadata, and redirect targets.
            </p>
          )}
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
            <Globe className="h-4 w-4 text-teal" /> Resource SEO Configuration
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              placeholder="Filter by title, ID, or slug..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-lg border border-surface-border pl-9 pr-3 py-1.5 text-sm text-ink focus:border-[#0095FF] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-surface-border text-ink-muted">
                <th className="py-2.5 pr-4 font-semibold">Resource</th>
                <th className="py-2.5 pr-4 font-semibold">SEO Title</th>
                <th className="py-2.5 pr-4 font-semibold">Slug</th>
                <th className="py-2.5 pr-4 font-semibold">Indexing</th>
                <th className="py-2.5 pr-4 font-semibold">Status</th>
                <th className="py-2.5 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filteredResources.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-ink-muted">
                    No resources found matching your filter.
                  </td>
                </tr>
              ) : (
                filteredResources.map((row) => (
                  <tr key={row.resource_id} className="hover:bg-surface-alt/60">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy">{row.title || row.resource_id}</p>
                      <p className="text-[11px] text-ink-muted">{row.resource_id}</p>
                    </td>
                    <td className="max-w-xs truncate py-3 pr-4 text-ink">{row.seo.seo_title || '—'}</td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-ink-muted">{row.seo.slug || '—'}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          row.seo.indexing_enabled
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {row.seo.indexing_enabled ? 'Index' : 'Noindex'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge variant={row.resource_status === 'published' ? 'success' : 'neutral'}>
                        {row.resource_status}
                      </StatusBadge>
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        href={`/admin/resources/${row.resource_id}/seo`}
                        className="inline-flex items-center rounded-md border border-surface-border px-2.5 py-1 text-xs font-medium text-navy hover:bg-surface-alt"
                      >
                        Edit SEO
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="flex items-center gap-2 text-base font-semibold text-navy">
          <Link2 className="h-4 w-4 text-teal" /> URL Redirects (301 / 302)
        </h2>
        <form onSubmit={handleCreateRedirect} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Old path (e.g. /resource/old-slug)"
            value={newOldPath}
            onChange={(e) => setNewOldPath(e.target.value)}
            className="rounded-lg border border-surface-border px-3 py-2 text-xs text-ink focus:border-[#0095FF] focus:outline-none"
          />
          <input
            type="text"
            placeholder="New path (e.g. /resource/new-slug)"
            value={newNewPath}
            onChange={(e) => setNewNewPath(e.target.value)}
            className="rounded-lg border border-surface-border px-3 py-2 text-xs text-ink focus:border-[#0095FF] focus:outline-none"
          />
          <select
            value={newRedirectType}
            onChange={(e) => setNewRedirectType(Number(e.target.value))}
            className="rounded-lg border border-surface-border px-3 py-2 text-xs text-ink focus:border-[#0095FF] focus:outline-none"
          >
            <option value={301}>301 Permanent</option>
            <option value={302}>302 Temporary</option>
          </select>
          <button
            type="submit"
            disabled={creatingRedirect}
            className="rounded-lg bg-[#0095FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0066FF] disabled:opacity-50"
          >
            {creatingRedirect ? 'Adding...' : 'Add Redirect'}
          </button>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-surface-border text-ink-muted">
                <th className="py-2 pr-4 font-semibold">Old Path</th>
                <th className="py-2 pr-4 font-semibold">New Path</th>
                <th className="py-2 pr-4 font-semibold">Type</th>
                <th className="py-2 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {redirects.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-ink-muted">
                    No redirects configured yet. Slug changes on published resources automatically record 301 redirects here.
                  </td>
                </tr>
              ) : (
                redirects.map((r) => (
                  <tr key={r.redirect_id}>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-ink">{r.old_path}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-navy">{r.new_path}</td>
                    <td className="py-2.5 pr-4">{r.redirect_type}</td>
                    <td className="py-2.5 text-ink-muted">{new Date(r.created_at).toLocaleString('en-IN')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
