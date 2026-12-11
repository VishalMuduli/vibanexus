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
  Globe,
  Layers,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Breadcrumb } from '@/components/ui/Breadcrumb';

const SIDEBAR_ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/sources', label: 'Government Sources', icon: Globe },
  { href: '/admin/resources', label: 'Resource Catalogue', icon: Database },
  { href: '/admin/upload', label: 'File Management', icon: UploadCloud },
  { href: '/admin/verify', label: 'Download Verification', icon: CheckCircle2 },
  { href: '/admin/gis', label: 'GIS Services', icon: Layers },
  { href: '/admin/ai', label: 'AI Configuration', icon: Cpu },
  { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/admin/users', label: 'User Management', icon: Users },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const currentItem =
    SIDEBAR_ITEMS.find((item) => item.href === pathname) || SIDEBAR_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-surface-muted text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-surface-border bg-white lg:flex">
        <div className="flex h-16 items-center border-b border-surface-border px-5">
          <Link href="/" className="flex items-center gap-2">
            <BrandLogo size="sm" />
          </Link>
        </div>
        <nav aria-label="Admin sidebar" className="flex-1 space-y-1 p-3">
          {SIDEBAR_ITEMS.map((item) => {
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

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setSidebarOpen(false)}
          />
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
            <nav className="flex-1 space-y-1 p-3">
              {SIDEBAR_ITEMS.map((item) => {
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

      {/* Main Content Area */}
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

          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Notifications"
              className="rounded-md border border-surface-border bg-white p-2 text-ink-muted hover:border-teal hover:text-navy"
            >
              <Bell className="h-4 w-4" />
            </button>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-navy">
              <ShieldCheck className="h-3.5 w-3.5 text-teal" />
              Admin Console
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
