'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Compass,
  CreditCard,
  FileCheck,
  History,
  LayoutDashboard,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import { RequireAuth } from '@/components/auth/RequireAuth';

const CUSTOMER_NAV_ITEMS = [
  { href: '/dashboard', label: 'My Dashboard', icon: LayoutDashboard },
  { href: '/dashboard/identity-verification', label: 'Upload Identity Documents', icon: Upload },
  { href: '/dashboard/verification-status', label: 'Identity Verification Status', icon: ShieldCheck },
  { href: '/dashboard/subscription', label: 'Purchase Subscription', icon: CreditCard },
  { href: '/subscriptions', label: 'My Subscription', icon: FileCheck },
  { href: '/download-history', label: 'Download History', icon: History },
  { href: '/explore', label: 'Available GIS Resources', icon: Compass },
  { href: '/profile', label: 'My Profile', icon: User },
];

export default function CustomerDashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <RequireAuth>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <nav
          aria-label="Customer account navigation"
          className="mb-6 flex flex-wrap items-center gap-1.5 rounded-lg border border-surface-border bg-white p-2 shadow-xs"
        >
          {CUSTOMER_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-navy text-white'
                    : 'text-ink hover:bg-surface-muted hover:text-navy'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-teal-light' : 'text-teal'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {children}
      </div>
    </RequireAuth>
  );
}
