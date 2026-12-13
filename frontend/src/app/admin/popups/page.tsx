'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Trash2, Upload } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type {
  PopupAppearance,
  PopupAudience,
  PopupCategory,
  PopupDisplayPosition,
  PopupFrequency,
  PopupRecord,
} from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

const CATEGORY_OPTIONS: Array<{ value: PopupCategory; label: string }> = [
  { value: 'identity_document_upload', label: 'Identity Document Upload' },
  { value: 'identity_verification_info', label: 'Identity Verification Information' },
  { value: 'subscription_offers', label: 'Subscription Offers' },
  { value: 'payment_notifications', label: 'Payment Notifications' },
  { value: 'website_announcements', label: 'Website Announcements' },
  { value: 'maintenance_notifications', label: 'Maintenance Notifications' },
  { value: 'important_customer_notices', label: 'Important Customer Notices' },
];

export default function AdminPopupsPage() {
  const [popups, setPopups] = useState<PopupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewPopup, setPreviewPopup] = useState<Partial<PopupRecord> | null>(null);
  const [saving, setSaving] = useState(false);

  const [category, setCategory] = useState<PopupCategory>('website_announcements');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [displayPosition, setDisplayPosition] = useState<PopupDisplayPosition>('center');
  const [appearance, setAppearance] = useState<PopupAppearance>('standard');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [displayFrequency, setDisplayFrequency] = useState<PopupFrequency>('once_per_session');
  const [targetAudience, setTargetAudience] = useState<PopupAudience>('all');
  const [priority, setPriority] = useState(10);
  const [enabled, setEnabled] = useState(true);
  const [published, setPublished] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPopups(await apiClient.popups.adminList());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process request. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setCategory('website_announcements');
    setTitle('');
    setDescription('');
    setContent('');
    setBannerUrl('');
    setDisplayPosition('center');
    setAppearance('standard');
    setStartDate('');
    setEndDate('');
    setDisplayFrequency('once_per_session');
    setTargetAudience('all');
    setPriority(10);
    setEnabled(true);
    setPublished(false);
  };

  const startEdit = (p: PopupRecord) => {
    setEditingId(p.popup_id);
    setCategory(p.category);
    setTitle(p.title);
    setDescription(p.description || '');
    setContent(p.content || '');
    setBannerUrl(p.banner_url || '');
    setDisplayPosition(p.display_position);
    setAppearance(p.appearance);
    setStartDate(p.start_date ? p.start_date.slice(0, 16) : '');
    setEndDate(p.end_date ? p.end_date.slice(0, 16) : '');
    setDisplayFrequency(p.display_frequency);
    setTargetAudience(p.target_audience);
    setPriority(p.priority);
    setEnabled(p.enabled);
    setPublished(p.published);
  };

  const handleBannerUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const res = await apiClient.popups.adminUploadBanner(file);
      setBannerUrl(res.banner_url);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process banner upload. Please try again.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        category,
        title: title.trim(),
        description: description.trim(),
        content: content.trim(),
        banner_url: bannerUrl.trim() || null,
        display_position: displayPosition,
        appearance,
        start_date: startDate ? new Date(startDate).toISOString() : null,
        end_date: endDate ? new Date(endDate).toISOString() : null,
        display_frequency: displayFrequency,
        target_audience: targetAudience,
        priority: Number(priority) || 10,
        enabled,
        published,
      };
      if (editingId) {
        await apiClient.popups.adminUpdate(editingId, payload);
      } else {
        await apiClient.popups.adminCreate(payload);
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process request. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (p: PopupRecord) => {
    setError(null);
    try {
      if (p.published) {
        await apiClient.popups.adminUnpublish(p.popup_id);
      } else {
        await apiClient.popups.adminPublish(p.popup_id);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process publish status update.');
    }
  };

  const toggleEnabled = async (p: PopupRecord) => {
    setError(null);
    try {
      await apiClient.popups.adminUpdate(p.popup_id, { enabled: !p.enabled });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process popup update.');
    }
  };

  const handleDelete = async (p: PopupRecord) => {
    setError(null);
    try {
      await apiClient.popups.adminDelete(p.popup_id);
      if (editingId === p.popup_id) resetForm();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to process delete request.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy">Popup Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Create, schedule, preview, and publish customer-facing popups and identity upload instructions.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={resetForm}>
          <Plus className="mr-1 h-4 w-4" /> New Popup
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5 text-xs">
        <h2 className="text-sm font-semibold text-navy">
          {editingId ? 'Edit Popup Configuration' : 'Create Announcement / Notice Popup'}
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block font-medium text-navy">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PopupCategory)}
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Popup title"
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Priority (1 = highest)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value))}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Short Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary"
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Banner Image URL or Upload</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={bannerUrl}
                  onChange={(e) => setBannerUrl(e.target.value)}
                  placeholder="https://... or upload image"
                  className="flex-1 rounded-md border border-surface-border px-3 py-2"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-surface-border bg-surface-muted px-3 py-2 font-medium text-navy hover:border-teal">
                  <Upload className="h-3.5 w-3.5" /> Upload
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleBannerUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-navy">Popup Content / Instructions</label>
            <textarea
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Detailed message or instructions..."
              className="w-full rounded-md border border-surface-border px-3 py-2"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block font-medium text-navy">Display Position</label>
              <select
                value={displayPosition}
                onChange={(e) => setDisplayPosition(e.target.value as PopupDisplayPosition)}
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2"
              >
                <option value="center">Center Modal</option>
                <option value="top_banner">Top Banner</option>
                <option value="bottom_right">Bottom Right</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Appearance</label>
              <select
                value={appearance}
                onChange={(e) => setAppearance(e.target.value as PopupAppearance)}
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2"
              >
                <option value="standard">Standard</option>
                <option value="highlight">Highlight (Teal)</option>
                <option value="warning">Warning (Amber)</option>
                <option value="minimal">Minimal</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Display Frequency</label>
              <select
                value={displayFrequency}
                onChange={(e) => setDisplayFrequency(e.target.value as PopupFrequency)}
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2"
              >
                <option value="once_per_session">Once per session</option>
                <option value="once_per_day">Once per day</option>
                <option value="once_ever">Once ever</option>
                <option value="always">Every visit</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">Target Audience</label>
              <select
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as PopupAudience)}
                className="w-full rounded-md border border-surface-border bg-white px-3 py-2"
              >
                <option value="all">All Visitors</option>
                <option value="authenticated">Signed-In Users</option>
                <option value="unverified_kyc">Unverified KYC Users</option>
                <option value="free_users">Free Plan / Trial Users</option>
                <option value="paid_users">Paid Subscribers</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-navy">Start Date &amp; Time</label>
              <input
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-navy">End Date &amp; Time</label>
              <input
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-md border border-surface-border px-3 py-2"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>Enabled</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              <span>Published</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Popup' : 'Create Popup'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setPreviewPopup({
                  title: title || 'Preview Title',
                  description,
                  content,
                  banner_url: bannerUrl || null,
                  appearance,
                })
              }
            >
              <Eye className="mr-1 h-3.5 w-3.5" /> Preview
            </Button>
            {editingId && (
              <Button type="button" size="sm" variant="outline" onClick={resetForm}>
                Cancel Edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card className="overflow-x-auto">
        <div className="border-b border-surface-border px-4 py-3">
          <h2 className="text-sm font-semibold text-navy">Configured Popups ({popups.length})</h2>
        </div>
        {loading ? (
          <p className="p-4 text-xs text-ink-muted">Loading popups...</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title &amp; Category</th>
                <th className="px-4 py-3">Audience &amp; Position</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {popups.map((p) => (
                <tr key={p.popup_id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-navy">{p.title}</p>
                    <p className="text-[11px] text-ink-muted">
                      {p.category.replace(/_/g, ' ')} · Priority {p.priority}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">
                    {p.target_audience.replace(/_/g, ' ')} · {p.display_position.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge variant={p.enabled ? 'teal' : 'neutral'}>
                        {p.enabled ? 'Enabled' : 'Disabled'}
                      </StatusBadge>
                      <StatusBadge variant={p.published ? 'success' : 'warning'}>
                        {p.published ? 'Published' : 'Draft'}
                      </StatusBadge>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => startEdit(p)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void toggleEnabled(p)}>
                        {p.enabled ? 'Disable' : 'Enable'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void togglePublish(p)}>
                        {p.published ? 'Unpublish' : 'Publish'}
                      </Button>
                      {!p.is_mandatory && (
                        <Button size="sm" variant="outline" onClick={() => void handleDelete(p)}>
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {previewPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-surface-border bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy">{previewPopup.title}</h3>
            {previewPopup.banner_url && (
              <img
                src={previewPopup.banner_url}
                alt={previewPopup.title || 'Preview'}
                className="mt-3 max-h-48 w-full rounded-lg object-cover"
              />
            )}
            {previewPopup.description && (
              <p className="mt-2 text-xs text-ink-muted">{previewPopup.description}</p>
            )}
            {previewPopup.content && (
              <p className="mt-2 whitespace-pre-line text-xs">{previewPopup.content}</p>
            )}
            <div className="mt-4 flex justify-end">
              <Button size="sm" onClick={() => setPreviewPopup(null)}>
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
