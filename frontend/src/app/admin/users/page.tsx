'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Eye, RefreshCw, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
import { useAuth } from '@/context/AuthContext';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

function AdminUsersContent() {
  const { user, role, loading: authLoading } = useAuth();
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [kycFilter, setKycFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [subscriptionFilter, setSubscriptionFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'downloads' | 'recent'>('recent');
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [selectedProfile, setSelectedProfile] = useState<Record<string, unknown> | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editDesig, setEditDesig] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; contentType: string; filename: string } | null>(null);

  const loadCustomers = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      const rows = await apiClient.adminKycAndSubs.listCustomers(searchQuery.trim() || undefined, token);
      setCustomers(rows);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load customer records.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, searchQuery, user]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const openProfile = async (uid: string) => {
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const data = await apiClient.adminKycAndSubs.getCustomerFullProfile(uid, token);
      setSelectedProfile(data);
      const u = (data.user as Record<string, unknown>) || {};
      const k = (data.kyc as Record<string, unknown>) || {};
      setEditName(String(k.full_name || u.full_name || ''));
      setEditEmail(String(k.email || u.email || ''));
      setEditMobile(String(k.mobile_number || ''));
      setEditOrg(String(u.organization || ''));
      setEditDesig(String(u.designation || ''));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load customer profile.');
    }
  };

  const handleSaveCustomerUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile) return;
    setSavingEdit(true);
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const uid = String(selectedProfile.user_id);
      const updated = await apiClient.adminKycAndSubs.updateCustomer(
        uid,
        {
          full_name: editName.trim() || undefined,
          email: editEmail.trim() || undefined,
          mobile_number: editMobile.trim() || undefined,
          organization: editOrg.trim() || undefined,
          designation: editDesig.trim() || undefined,
          reason: actionReason.trim() || 'Admin updated customer profile',
        },
        token
      );
      setSelectedProfile(updated);
      setStatusMsg('Customer profile updated and logged in activity history.');
      await loadCustomers();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update customer record.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSuspendOrReactivate = async (uid: string, currentlySuspended: boolean) => {
    if (!actionReason.trim()) {
      setError('Please enter a reason before suspending or reactivating an account.');
      return;
    }
    setError(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      if (currentlySuspended) {
        await apiClient.adminKycAndSubs.reactivateCustomer(uid, actionReason.trim(), token);
        setStatusMsg('Customer account reactivated.');
      } else {
        await apiClient.adminKycAndSubs.suspendCustomer(uid, actionReason.trim(), token);
        setStatusMsg('Customer account suspended.');
      }
      await loadCustomers();
      if (selectedProfile && String(selectedProfile.user_id) === uid) {
        await openProfile(uid);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Account status update failed.');
    }
  };

  const handleRoleChange = async (uid: string, newRole: 'public_user' | 'admin' | 'super_admin') => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.admin.assignUserRole(uid, newRole, token);
      setStatusMsg(`Updated role for ${uid} to ${newRole}.`);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Role update failed.');
    }
  };

  const handleViewDoc = async (uid: string, docType: string, filename: string, download = false, versionId?: string) => {
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const sp = new URLSearchParams();
      if (download) sp.set('download', 'true');
      if (versionId) sp.set('version_id', versionId);
      const qs = sp.toString();
      const resp = await fetch(
        `${env.apiBaseUrl}/admin/kyc/${encodeURIComponent(uid)}/documents/${encodeURIComponent(docType)}/file${qs ? `?${qs}` : ''}`,
        { headers }
      );
      if (!resp.ok) throw new Error('Unable to decrypt customer document.');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = filename || `${docType}.bin`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
      } else {
        setPreviewDoc({
          title: `${docType.replace(/_/g, ' ').toUpperCase()} — ${filename}`,
          url: objUrl,
          contentType: blob.type,
          filename,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to access document.');
    }
  };

  const filtered = customers
    .filter((c) => {
      const kyc = String(c.kyc_status || 'not_submitted').toLowerCase();
      const acct = String(c.account_status || 'active').toLowerCase();
      const subStatus = String(c.subscription_status || 'none').toLowerCase();
      if (kycFilter) {
        if (kycFilter === 'pending_verification') {
          if (!['pending_verification', 'manual_review_required', 'processing', 'documents_submitted'].includes(kyc)) {
            return false;
          }
        } else if (kyc !== kycFilter) {
          return false;
        }
      }
      if (accountFilter && acct !== accountFilter) return false;
      if (subscriptionFilter) {
        if (subscriptionFilter === 'none') {
          if (subStatus !== 'none' && subStatus !== '' && subStatus !== 'null') return false;
        } else if (subStatus !== subscriptionFilter) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.full_name || '').localeCompare(String(b.full_name || ''));
      }
      if (sortBy === 'downloads') {
        return Number(b.downloads_used_today || 0) - Number(a.downloads_used_today || 0);
      }
      return 0;
    });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedCustomers = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy">User &amp; Customer Management</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Inspect customer profiles, KYC &amp; subscription status, uploaded documents, activity history, and account controls.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void loadCustomers()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={loadCustomers} />}
      {statusMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, email, mobile, or user ID..."
          className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <select
          value={kycFilter}
          onChange={(e) => setKycFilter(e.target.value)}
          aria-label="Filter by KYC Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All KYC Statuses</option>
          <option value="not_submitted">Not Submitted</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="resubmission_required">Resubmission Required</option>
        </select>
        <select
          value={accountFilter}
          onChange={(e) => {
            setAccountFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by Account Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Account Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
        <select
          value={subscriptionFilter}
          onChange={(e) => {
            setSubscriptionFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by Subscription Status"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Subscriptions</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="suspended">Suspended</option>
          <option value="none">No Subscription</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'name' | 'downloads' | 'recent')}
          aria-label="Sort Customers"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="recent">Default Order</option>
          <option value="name">Name (A–Z)</option>
          <option value="downloads">Downloads Today</option>
        </select>
        <input
          type="text"
          value={actionReason}
          onChange={(e) => setActionReason(e.target.value)}
          placeholder="Reason for suspend / reactivate / update..."
          className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading customers...</p>
      ) : filtered.length === 0 ? (
        <EmptyState title="No Customers Found" description="No customer records match the current search or filters." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">KYC Status</th>
                <th className="px-4 py-3">Subscription</th>
                <th className="px-4 py-3">Account</th>
                {role === 'super_admin' && <th className="px-4 py-3">Role</th>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {pagedCustomers.map((c) => {
                const uid = String(c.user_id);
                const kycStatus = String(c.kyc_status || 'not_submitted');
                const acctStatus = String(c.account_status || 'active');
                const isSuspended = acctStatus === 'suspended';
                return (
                  <tr key={uid}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{String(c.full_name || 'Unnamed')}</p>
                      <p className="font-mono text-[10px] text-ink-muted">{uid}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{String(c.email || '—')}</p>
                      <p className="text-[11px] text-ink-muted">{String(c.mobile_number || '—')}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        variant={
                          kycStatus === 'approved'
                            ? 'success'
                            : kycStatus === 'rejected' || kycStatus === 'suspended'
                              ? 'danger'
                              : kycStatus === 'not_submitted'
                                ? 'neutral'
                                : 'warning'
                        }
                      >
                        {kycStatus.replace(/_/g, ' ')}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy">{String(c.plan_name || 'None')}</p>
                      <p className="text-[11px] text-ink-muted">
                        {String(c.subscription_status || 'none')} · {String(c.downloads_used_today ?? 0)}/{String(c.daily_download_limit ?? 0)} today
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge variant={isSuspended ? 'danger' : 'teal'}>{acctStatus}</StatusBadge>
                    </td>
                    {role === 'super_admin' && (
                      <td className="px-4 py-3">
                        <select
                          value={String(c.role || 'public_user')}
                          onChange={(e) =>
                            void handleRoleChange(uid, e.target.value as 'public_user' | 'admin' | 'super_admin')
                          }
                          aria-label={`Role for ${String(c.email || uid)}`}
                          className="rounded border border-surface-border bg-white px-2 py-1 text-xs text-navy"
                        >
                          <option value="public_user">public_user</option>
                          <option value="admin">admin</option>
                          <option value="super_admin">super_admin</option>
                        </select>
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => void openProfile(uid)}>
                          <Eye className="mr-1 h-3 w-3" /> Open Profile
                        </Button>
                        {isSuspended ? (
                          <Button size="sm" variant="outline" onClick={() => void handleSuspendOrReactivate(uid, true)}>
                            <UserCheck className="mr-1 h-3 w-3" /> Reactivate
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => void handleSuspendOrReactivate(uid, false)}>
                            <UserX className="mr-1 h-3 w-3" /> Suspend
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-surface-border px-4 py-3 text-xs text-ink-muted">
            <span>
              Showing {pagedCustomers.length} of {filtered.length} customers (Page {safePage} of {totalPages})
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      {selectedProfile && (
        <Card className="fixed inset-4 z-50 flex flex-col overflow-hidden border-navy bg-white p-5 text-xs shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-teal" />
              <h2 className="text-sm font-bold text-navy">
                Customer Profile — {String((selectedProfile.user as Record<string, unknown>)?.full_name || selectedProfile.user_id)}
              </h2>
            </div>
            <Button size="sm" variant="outline" onClick={() => setSelectedProfile(null)}>
              Close
            </Button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto pr-1">
            <div className="grid gap-3 rounded-lg border border-surface-border bg-white p-4 sm:grid-cols-4">
              <div>
                <span className="text-ink-muted">Customer ID</span>
                <p className="font-mono font-semibold text-navy">{String(selectedProfile.user_id)}</p>
              </div>
              <div>
                <span className="text-ink-muted">KYC Status</span>
                <p className="font-semibold text-navy uppercase">
                  {String((selectedProfile.kyc as Record<string, unknown>)?.status || 'not_submitted').replace(/_/g, ' ')}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Aadhaar / PAN (Masked)</span>
                <p className="font-mono text-navy">
                  {String((selectedProfile.kyc as Record<string, unknown>)?.aadhaar_masked || '—')} ·{' '}
                  {String((selectedProfile.kyc as Record<string, unknown>)?.pan_masked || '—')}
                </p>
              </div>
              <div>
                <span className="text-ink-muted">Registered / Last Login</span>
                <p className="font-mono text-[11px] text-navy">
                  {String((selectedProfile.user as Record<string, unknown>)?.created_at || '—').slice(0, 10)} ·{' '}
                  {String((selectedProfile.user as Record<string, unknown>)?.last_login || '—').slice(0, 10)}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveCustomerUpdate} className="space-y-3 rounded-lg border border-surface-border bg-surface-muted p-4">
              <h3 className="font-semibold text-navy">Customer Information &amp; Record Update</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-ink-muted">Full Name</span>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="mt-1 w-full rounded border border-surface-border bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-ink-muted">Email</span>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="mt-1 w-full rounded border border-surface-border bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-ink-muted">Mobile Number</span>
                  <input
                    type="text"
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                    className="mt-1 w-full rounded border border-surface-border bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-ink-muted">Organization</span>
                  <input
                    type="text"
                    value={editOrg}
                    onChange={(e) => setEditOrg(e.target.value)}
                    className="mt-1 w-full rounded border border-surface-border bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-ink-muted">Designation</span>
                  <input
                    type="text"
                    value={editDesig}
                    onChange={(e) => setEditDesig(e.target.value)}
                    className="mt-1 w-full rounded border border-surface-border bg-white px-2.5 py-1.5"
                  />
                </label>
                <div className="flex items-end">
                  <Button type="submit" size="sm" loading={savingEdit}>
                    Save Customer Record
                  </Button>
                </div>
              </div>
            </form>

            <div>
              <h3 className="mb-2 font-semibold text-navy">
                Uploaded KYC Documents ({Array.isArray(selectedProfile.documents) ? selectedProfile.documents.length : 0})
              </h3>
              {!Array.isArray(selectedProfile.documents) || selectedProfile.documents.length === 0 ? (
                <p className="text-ink-muted">No identity documents uploaded.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(selectedProfile.documents as Array<Record<string, unknown>>).map((d, idx) => (
                    <div
                      key={`${String(d.doc_type)}-${idx}`}
                      className="flex flex-wrap items-center gap-2 rounded border border-surface-border bg-surface-muted px-3 py-1.5"
                    >
                      <span className="font-semibold text-navy">{String(d.doc_type).replace(/_/g, ' ').toUpperCase()}</span>
                      <span className="text-ink-muted">
                        {String(d.filename || '')}
                        {d.size_bytes ? ` · ${(Number(d.size_bytes) / 1024).toFixed(0)} KB` : ''}
                        {d.uploaded_at ? ` · ${String(d.uploaded_at).slice(0, 16).replace('T', ' ')}` : ''}
                      </span>
                      {d.is_current === false && <StatusBadge variant="neutral">Previous Version</StatusBadge>}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handleViewDoc(
                            String(selectedProfile.user_id),
                            String(d.doc_type),
                            String(d.filename || 'doc'),
                            false,
                            d.version_id ? String(d.version_id) : undefined
                          )
                        }
                      >
                        Preview
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handleViewDoc(
                            String(selectedProfile.user_id),
                            String(d.doc_type),
                            String(d.filename || 'doc'),
                            true,
                            d.version_id ? String(d.version_id) : undefined
                          )
                        }
                      >
                        Download
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-1 font-semibold text-navy">
                  Subscriptions ({Array.isArray(selectedProfile.subscriptions) ? selectedProfile.subscriptions.length : 0})
                </h3>
                <pre className="max-h-44 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                  {JSON.stringify(selectedProfile.subscriptions || [], null, 2)}
                </pre>
              </div>
              <div>
                <h3 className="mb-1 font-semibold text-navy">
                  Payment History ({Array.isArray(selectedProfile.payments) ? selectedProfile.payments.length : 0})
                </h3>
                <pre className="max-h-44 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                  {JSON.stringify(selectedProfile.payments || [], null, 2)}
                </pre>
              </div>
              <div>
                <h3 className="mb-1 font-semibold text-navy">
                  Verification History ({Array.isArray(selectedProfile.verification_history) ? selectedProfile.verification_history.length : 0})
                </h3>
                <pre className="max-h-44 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                  {JSON.stringify(selectedProfile.verification_history || [], null, 2)}
                </pre>
              </div>
              <div>
                <h3 className="mb-1 font-semibold text-navy">
                  Activity History ({Array.isArray(selectedProfile.activity_history) ? selectedProfile.activity_history.length : 0})
                </h3>
                <pre className="max-h-44 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                  {JSON.stringify(selectedProfile.activity_history || [], null, 2)}
                </pre>
              </div>
              <div className="md:col-span-2">
                <h3 className="mb-1 font-semibold text-navy">
                  Download History ({Array.isArray(selectedProfile.downloads) ? selectedProfile.downloads.length : 0})
                </h3>
                <pre className="max-h-44 overflow-auto rounded border border-surface-border bg-surface-muted p-2 font-mono text-[11px]">
                  {JSON.stringify(selectedProfile.downloads || [], null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </Card>
      )}

      {previewDoc && (
        <Card className="fixed inset-6 z-50 flex flex-col overflow-hidden border-navy bg-white p-5 shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-surface-border pb-2">
            <h2 className="text-sm font-semibold text-navy">{previewDoc.title}</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                URL.revokeObjectURL(previewDoc.url);
                setPreviewDoc(null);
              }}
            >
              Close Viewer
            </Button>
          </div>
          <div className="flex-1 overflow-auto bg-surface-muted p-4 text-center">
            {previewDoc.contentType.includes('pdf') ? (
              <iframe src={previewDoc.url} title={previewDoc.title} className="h-full min-h-[420px] w-full rounded border" />
            ) : (
              <img src={previewDoc.url} alt={previewDoc.title} className="mx-auto max-h-[70vh] rounded border object-contain" />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireAuth allowedRoles={['admin', 'super_admin']}>
      <AdminUsersContent />
    </RequireAuth>
  );
}
