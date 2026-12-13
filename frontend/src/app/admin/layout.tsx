'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  FolderTree,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/api-client';
import { env } from '@/lib/env';
import type { AdminKycNotificationRecord, AdminNotificationItem } from '@/types';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Breadcrumb } from '@/components/ui/Breadcrumb';

const ADMIN_ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, superOnly: false },
  { href: '/admin/forest-environment', label: 'Forest & Env', icon: Layers, superOnly: false },
  { href: '/admin/resources', label: 'Resource Catalogue', icon: Database, superOnly: false },
  { href: '/admin/resource-updates', label: 'Resource Updates', icon: Layers, superOnly: false },
  { href: '/admin/gis-data', label: 'GIS Data', icon: Layers, superOnly: false },
  { href: '/admin/satellite-data', label: 'Satellite Data', icon: Layers, superOnly: false },
  { href: '/admin/map-gallery', label: 'Map Gallery', icon: Layers, superOnly: false },
  { href: '/admin/map-preview-settings', label: 'Map Preview', icon: Settings, superOnly: false },
  { href: '/admin/administrative-boundaries', label: 'India Boundaries', icon: Globe, superOnly: false },
  { href: '/admin/categories', label: 'Categories', icon: FolderTree, superOnly: false },
  { href: '/admin/files', label: 'File Management', icon: UploadCloud, superOnly: false },
  { href: '/admin/download-verification', label: 'Download Verification', icon: CheckCircle2, superOnly: false },
  { href: '/admin/gis', label: 'GIS Services', icon: Layers, superOnly: false },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3, superOnly: false },
  { href: '/admin/seo', label: 'SEO & Discovery', icon: Globe, superOnly: false },
  { href: '/admin/users', label: 'User Management', icon: Users, superOnly: false },
  { href: '/admin/kyc', label: 'KYC Verification', icon: ShieldCheck, superOnly: false },
  { href: '/admin/subscriptions', label: 'Subscriptions', icon: CheckCircle2, superOnly: false },
  { href: '/admin/popups', label: 'Popup Management', icon: Bell, superOnly: false },
  { href: '/admin/upload-settings', label: 'Upload Settings', icon: UploadCloud, superOnly: false },
  { href: '/admin/roles', label: 'Role Management', icon: KeyRound, superOnly: true },
  { href: '/admin/ai-settings', label: 'AI Settings', icon: Cpu, superOnly: true },
  { href: '/admin/system-settings', label: 'System Settings', icon: Settings, superOnly: true },
  { href: '/admin/performance', label: 'Performance', icon: BarChart3, superOnly: false },
  { href: '/admin/security', label: 'Security & Audit', icon: Lock, superOnly: false },
  { href: '/admin/activity-logs', label: 'Activity Logs', icon: BarChart3, superOnly: false },
  { href: '/admin/profile', label: 'Admin Profile', icon: Users, superOnly: false },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, role, profile, logout, loading: authLoading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Separate KYC Verification Notifications state
  const [kycNotifs, setKycNotifs] = useState<AdminKycNotificationRecord[]>([]);
  const [kycPendingCount, setKycPendingCount] = useState(0);
  const [kycNotifOpen, setKycNotifOpen] = useState(false);

  // General operational notifications state
  const [generalNotifs, setGeneralNotifs] = useState<AdminNotificationItem[]>([]);
  const [generalNotifOpen, setGeneralNotifOpen] = useState(false);

  const kycPopoverRef = useRef<HTMLDivElement | null>(null);
  const generalPopoverRef = useRef<HTMLDivElement | null>(null);

  const fetchKycNotifs = useCallback(async () => {
    if (authLoading || !user) return;
    try {
      const token = (await user.getIdToken()) || undefined;
      const res = await apiClient.adminKycAndSubs.listKycNotifications('pending', token);
      setKycNotifs(res.notifications || []);
      setKycPendingCount(res.pending_count ?? (res.notifications?.length || 0));
    } catch {
      // ignore transient errors
    }
  }, [authLoading, user]);

  const fetchGeneralNotifs = useCallback(async () => {
    if (authLoading || !user) return;
    try {
      const items = await apiClient.adminDashboard.getNotifications();
      setGeneralNotifs(items);
    } catch {
      // ignore transient errors
    }
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void fetchKycNotifs();
    void fetchGeneralNotifs();

    let cancelled = false;
    const controller = new AbortController();

    const startStream = async () => {
      try {
        const token = await user.getIdToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const resp = await fetch(`${env.apiBaseUrl}/admin/kyc-notifications/stream`, {
          headers,
          signal: controller.signal,
        });
        if (!resp.ok || !resp.body) return;
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const chunk of parts) {
            const line = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (line) {
              try {
                const parsed = JSON.parse(line.slice(6)) as {
                  pending_count?: number;
                  notifications?: AdminKycNotificationRecord[];
                };
                if (Array.isArray(parsed.notifications)) {
                  setKycNotifs(parsed.notifications);
                  setKycPendingCount(parsed.pending_count ?? parsed.notifications.length);
                }
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      } catch {
        // fallback polling handles updates if SSE disconnects
      }
    };

    void startStream();
    const pollTimer = setInterval(() => {
      void fetchKycNotifs();
    }, 10000);

    const handleRefreshEvent = () => {
      void fetchKycNotifs();
    };
    window.addEventListener('viba:kyc-notifications-refresh', handleRefreshEvent);

    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(pollTimer);
      window.removeEventListener('viba:kyc-notifications-refresh', handleRefreshEvent);
    };
  }, [authLoading, user, fetchKycNotifs, fetchGeneralNotifs]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (kycPopoverRef.current && !kycPopoverRef.current.contains(e.target as Node)) {
        setKycNotifOpen(false);
      }
      if (generalPopoverRef.current && !generalPopoverRef.current.contains(e.target as Node)) {
        setGeneralNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleItems = ADMIN_ITEMS.filter((item) => !item.superOnly || role === 'super_admin');
  const currentItem = visibleItems.find((item) => item.href === pathname) || visibleItems[0];

  return (
    <RequireAuth allowedRoles={['admin', 'super_admin']} requireVerifiedEmail>
      <div className="flex min-h-screen bg-surface-muted text-ink">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-surface-border bg-white lg:flex">
          <div className="flex h-16 items-center border-b border-surface-border px-5">
            <Link href="/" className="flex items-center gap-2">
              <BrandLogo size="sm" />
            </Link>
          </div>
          <nav aria-label="Admin sidebar" className="flex-1 space-y-1 overflow-y-auto p-3">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-navy text-white'
                      : 'text-ink hover:bg-surface-muted hover:text-navy'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-teal-light' : 'text-ink-muted'}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-surface-border p-4 text-xs text-ink-muted">
            <Link href="/" className="font-medium text-teal-dark hover:underline">
              &larr; Return to Platform
            </Link>
          </div>
        </aside>

        {sidebarOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="fixed inset-0 bg-slate-900/30" onClick={() => setSidebarOpen(false)} />
            <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
              <div className="flex h-16 items-center justify-between border-b border-surface-border px-4">
                <BrandLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close sidebar"
                  className="rounded-md p-1 text-ink-muted hover:bg-surface-muted"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                        active ? 'bg-navy text-white' : 'text-ink hover:bg-surface-muted'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-surface-border bg-white px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open admin menu"
                className="rounded-md p-1.5 text-ink-muted hover:bg-surface-muted lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <Breadcrumb
                  items={[
                    { label: 'Admin', href: '/admin' },
                    ...(currentItem.href !== '/admin' ? [{ label: currentItem.label }] : []),
                  ]}
                />
                <p className="text-sm font-semibold text-navy">{currentItem.label}</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Separate Dedicated KYC Verification Notifications Button */}
              <div className="relative" ref={kycPopoverRef}>
                <button
                  type="button"
                  onClick={() => {
                    setKycNotifOpen((prev) => !prev);
                    setGeneralNotifOpen(false);
                    void fetchKycNotifs();
                  }}
                  aria-label="KYC Verification Notifications"
                  className="relative inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
                >
                  <ShieldAlert className={`h-4 w-4 ${kycPendingCount > 0 ? 'text-amber-600' : 'text-teal'}`} />
                  <span className="hidden md:inline">KYC Notifications</span>
                  {kycPendingCount > 0 && (
                    <span
                      data-testid="kyc-notification-badge"
                      className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white"
                    >
                      {kycPendingCount}
                    </span>
                  )}
                </button>

                {kycNotifOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-96 max-w-[92vw] rounded-xl border border-surface-border bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
                      <div>
                        <p className="text-xs font-bold text-navy">KYC Verification Notifications</p>
                        <p className="text-[11px] text-ink-muted">
                          {kycPendingCount} pending {kycPendingCount === 1 ? 'request' : 'requests'} awaiting admin action
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setKycNotifOpen(false)}
                        aria-label="Close KYC notifications"
                        className="rounded p-1 text-ink-muted hover:bg-surface-muted"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="max-h-96 divide-y divide-surface-border overflow-y-auto">
                      {kycNotifs.length === 0 ? (
                        <div className="p-4 text-center text-xs text-ink-muted">
                          No pending KYC verification notifications.
                        </div>
                      ) : (
                        kycNotifs.map((n) => (
                          <div key={n.notification_id} className="space-y-1.5 p-3.5 text-xs hover:bg-surface-muted/60">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-navy">{n.title || 'New KYC Verification Request'}</p>
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                {n.kyc_status.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <p className="text-[11px] text-ink-muted">
                              {n.message || 'A customer has submitted identity documents for verification.'}
                            </p>
                            <div className="space-y-0.5 rounded bg-surface-muted p-2 text-[11px] text-navy">
                              <p><span className="font-semibold">Customer:</span> {n.customer_name}</p>
                              <p className="font-mono text-[10px]"><span className="font-sans font-semibold">Customer ID:</span> {n.user_id}</p>
                              <p><span className="font-semibold">Email:</span> {n.email || '—'}</p>
                              <p><span className="font-semibold">Mobile:</span> {n.mobile_number || '—'}</p>
                              <p><span className="font-semibold">Submitted:</span> {n.submission_date} · {n.submission_time}</p>
                            </div>
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setKycNotifOpen(false);
                                  router.push(`/admin/kyc?userId=${encodeURIComponent(n.user_id)}`);
                                }}
                                className="inline-flex items-center rounded-md bg-navy px-2.5 py-1 text-[11px] font-medium text-white hover:bg-navy/90"
                              >
                                View KYC Request
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* General Operational Notifications Button */}
              <div className="relative" ref={generalPopoverRef}>
                <button
                  type="button"
                  onClick={() => {
                    setGeneralNotifOpen((prev) => !prev);
                    setKycNotifOpen(false);
                    void fetchGeneralNotifs();
                  }}
                  aria-label="Notifications"
                  className="relative rounded-md border border-surface-border bg-white p-2 text-ink-muted hover:border-teal hover:text-navy"
                >
                  <Bell className="h-4 w-4" />
                  {generalNotifs.some((n) => !n.read) && (
                    <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-teal" />
                  )}
                </button>
                {generalNotifOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-surface-border bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-surface-border px-4 py-2.5">
                      <p className="text-xs font-bold text-navy">System Notifications</p>
                      <button
                        type="button"
                        onClick={() => setGeneralNotifOpen(false)}
                        className="rounded p-1 text-ink-muted hover:bg-surface-muted"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="max-h-72 divide-y divide-surface-border overflow-y-auto">
                      {generalNotifs.length === 0 ? (
                        <p className="p-4 text-center text-xs text-ink-muted">No system notifications.</p>
                      ) : (
                        generalNotifs.map((n) => (
                          <Link
                            key={n.id}
                            href={n.href || '/admin'}
                            onClick={() => setGeneralNotifOpen(false)}
                            className="block p-3 text-xs hover:bg-surface-muted"
                          >
                            <p className="font-medium text-navy">{n.title}</p>
                            <p className="text-[11px] text-ink-muted">{n.module}</p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="hidden items-center gap-1.5 rounded-md border border-surface-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-navy sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-teal" />
                {profile?.full_name || role}
              </div>
              <button
                type="button"
                onClick={logout}
                title="Logout"
                className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:border-rose-300 hover:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </RequireAuth>
  );
}
