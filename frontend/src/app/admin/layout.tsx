'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Breadcrumb } from '@/components/ui/Breadcrumb';

const ADMIN_ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, superOnly: false },
  { href: '/admin/government-sources', label: 'Government Sources', icon: Globe, superOnly: false },
  { href: '/admin/government-connectors', label: 'Gov Connectors', icon: Globe, superOnly: false },
  { href: '/admin/data-gov-in', label: 'Data.gov.in', icon: Database, superOnly: false },
  { href: '/admin/forest-environment', label: 'Forest & Env', icon: Layers, superOnly: false },
  { href: '/admin/resources', label: 'Resource Catalogue', icon: Database, superOnly: false },
  { href: '/admin/toposheets', label: 'Toposheets', icon: Layers, superOnly: false },
  { href: '/admin/gis-data', label: 'GIS Data', icon: Layers, superOnly: false },
  { href: '/admin/government-documents', label: 'Gov Documents', icon: FolderTree, superOnly: false },
  { href: '/admin/satellite-data', label: 'Satellite Data', icon: Layers, superOnly: false },
  { href: '/admin/map-gallery', label: 'Map Gallery', icon: Layers, superOnly: false },
  { href: '/admin/map-preview-settings', label: 'Map Preview', icon: Settings, superOnly: false },
  { href: '/admin/administrative-boundaries', label: 'India Boundaries', icon: Globe, superOnly: false },
  { href: '/admin/categories', label: 'Categories', icon: FolderTree, superOnly: false },
  { href: '/admin/files', label: 'File Management', icon: UploadCloud, superOnly: false },
  { href: '/admin/download-verification', label: 'Download Verification', icon: CheckCircle2, superOnly: false },
  { href: '/admin/gis', label: 'GIS Services', icon: Layers, superOnly: false },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3, superOnly: false },
  { href: '/admin/users', label: 'User Management', icon: Users, superOnly: true },
  { href: '/admin/kyc', label: 'KYC Verification', icon: ShieldCheck, superOnly: false },
  { href: '/admin/subscriptions', label: 'Subscriptions', icon: CheckCircle2, superOnly: false },
  { href: '/admin/roles', label: 'Role Management', icon: KeyRound, superOnly: true },
  { href: '/admin/ai-settings', label: 'AI Settings', icon: Cpu, superOnly: true },
  { href: '/admin/system-settings', label: 'System Settings', icon: Settings, superOnly: true },
  { href: '/admin/security', label: 'Security & Audit', icon: Lock, superOnly: true },
  { href: '/admin/activity-logs', label: 'Activity Logs', icon: BarChart3, superOnly: false },
  { href: '/admin/profile', label: 'Admin Profile', icon: Users, superOnly: false },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { role, profile, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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
              &larr; Return to Public Portal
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
              <button
                type="button"
                aria-label="Notifications"
                className="rounded-md border border-surface-border bg-white p-2 text-ink-muted hover:border-teal hover:text-navy"
              >
                <Bell className="h-4 w-4" />
              </button>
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
