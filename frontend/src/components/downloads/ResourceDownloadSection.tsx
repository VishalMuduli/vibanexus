'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, FileCheck2, Loader2, Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient, type PublicDownloadableFileItem } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';

interface DownloadPermissionState {
  download_allowed: boolean;
  kyc_status: string;
  account_status: string;
  subscription_active: boolean;
  subscription_expired?: boolean;
  plan_code?: string | null;
  daily_limit: number;
  downloads_used_today: number;
  remaining_today: number;
  next_reset_at_ist?: string;
  reasons: string[];
}

interface Props {
  resourceId: string;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'Verified size pending';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResourceDownloadSection({ resourceId }: Props) {
  const { user, role } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const [files, setFiles] = useState<PublicDownloadableFileItem[]>([]);
  const [permission, setPermission] = useState<DownloadPermissionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await apiClient.downloadVerification.listPublicFiles(resourceId);
      setFiles(list);
      if (user) {
        const token = (await user.getIdToken()) || undefined;
        const perm = await apiClient.kyc.getDownloadPermission(token).catch(() => null);
        setPermission(perm);
      } else {
        setPermission(null);
      }
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [resourceId, user]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleDownload = async (item: PublicDownloadableFileItem, key: string) => {
    setActiveKey(key);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const auth = await apiClient.downloadVerification.requestDownload(
        {
          resource_id: item.resource_id,
          file_id: item.file_id || undefined,
        },
        token
      );
      setStatusMsg(auth.message);
      window.open(auth.download_url, '_blank', 'noopener,noreferrer');
      if (user) {
        const token2 = (await user.getIdToken()) || undefined;
        const perm = await apiClient.kyc.getDownloadPermission(token2).catch(() => null);
        setPermission(perm);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download authorization failed.');
    } finally {
      setActiveKey(null);
    }
  };

  if (loading) {
    return (
      <Card className="p-5">
        <p className="text-xs text-ink-muted">Checking verified file availability...</p>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-teal" />
          <h2 className="text-sm font-semibold text-navy">Verified Resource Files & Download</h2>
        </div>
        {isAdmin ? (
          <StatusBadge variant="success">Admin Unlimited Access</StatusBadge>
        ) : (
          permission && permission.download_allowed && (
            <StatusBadge variant="success">
              Remaining Today: {permission.remaining_today} / {permission.daily_limit}
            </StatusBadge>
          )
        )}
      </div>

      {!user && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-surface-border bg-surface-muted px-3 py-2 text-xs text-ink-muted">
          <span>Sign in, complete Aadhaar/PAN verification, and activate a plan to download verified GIS files.</span>
          <Link href="/login" className="font-semibold text-navy hover:underline">
            Sign In →
          </Link>
        </div>
      )}

      {user && !isAdmin && permission && !permission.download_allowed && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              {permission.kyc_status !== 'approved' ? (
                <p>
                  Downloads are disabled while your identity verification is{' '}
                  <strong>{permission.kyc_status.replace(/_/g, ' ').toUpperCase()}</strong>. Please upload your Aadhaar and PAN documents.
                </p>
              ) : !permission.subscription_active ? (
                <p>
                  {permission.subscription_expired
                    ? 'Your subscription has expired. Renew your plan to resume downloads.'
                    : 'No active subscription found. Purchase a plan to start downloading.'}
                </p>
              ) : permission.remaining_today <= 0 ? (
                <p>
                  Daily download limit ({permission.daily_limit}) reached. Next quota reset:{' '}
                  <strong>
                    {permission.next_reset_at_ist
                      ? `${permission.next_reset_at_ist.slice(0, 16).replace('T', ' ')} IST`
                      : '12:00 AM IST'}
                  </strong>
                  .
                </p>
              ) : (
                <p>{permission.reasons.join(' ')}</p>
              )}
            </div>
          </div>
          {permission.kyc_status !== 'approved' ? (
            <Link
              href="/profile?tab=verification"
              className="rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
            >
              Upload Identity Documents
            </Link>
          ) : !permission.subscription_active ? (
            <Link
              href="/profile?tab=subscription"
              className="rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
            >
              {permission.subscription_expired ? 'Renew Subscription' : 'Purchase Subscription'}
            </Link>
          ) : null}
        </div>
      )}

      {errorMsg ? (
        <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : null}

      {statusMsg ? (
        <div className="mt-3 rounded-md border border-teal/30 bg-teal/5 px-3 py-2 text-xs text-navy">
          {statusMsg}
        </div>
      ) : null}

      {files.length === 0 ? (
        <p className="mt-3 text-xs text-ink-muted">
          No verified downloadable files are currently attached to this resource.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {files.map((item, idx) => {
            const key = item.file_id || `ext-${idx}`;
            const isBusy = activeKey === key;
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-surface-border bg-surface-muted/40 p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-navy">{item.file_name}</span>
                    <StatusBadge variant="navy">{item.file_format}</StatusBadge>
                    <StatusBadge variant={item.downloadable ? 'success' : 'warning'}>
                      {item.availability_status.replace('_', ' ')}
                    </StatusBadge>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Size: {formatBytes(item.file_size_bytes)} · Version: {item.file_version} · Source:{' '}
                    {item.source_name || 'Verified Official Source'} · Access: {item.access_category}
                  </p>
                  {item.licence || item.last_verified_at ? (
                    <p className="text-[11px] text-ink-muted">
                      {item.licence ? `Licence: ${item.licence}` : ''}
                      {item.last_verified_at
                        ? ` · Verified: ${new Date(item.last_verified_at).toLocaleDateString()}`
                        : ''}
                    </p>
                  ) : null}
                  {!item.downloadable && item.unavailable_reason ? (
                    <p className="text-[11px] text-amber-700">{item.unavailable_reason}</p>
                  ) : null}
                </div>

                {item.downloadable ? (
                  <button
                    type="button"
                    disabled={isBusy || (!isAdmin && Boolean(user && permission && !permission.download_allowed))}
                    onClick={() => handleDownload(item, key)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy-light disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : item.is_external_link ? (
                      <ExternalLink className="h-3.5 w-3.5" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {isBusy ? 'Verifying...' : item.is_external_link ? 'Open Verified Source' : 'Download'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                    <Lock className="h-3.5 w-3.5" /> Unavailable
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
