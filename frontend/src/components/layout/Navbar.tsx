'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, Menu, ShieldCheck, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Search All' },
  { href: '/toposheets', label: 'Toposheets' },
  { href: '/gis-data', label: 'GIS Data' },
  { href: '/documents', label: 'Gov Documents' },
  { href: '/satellite', label: 'Satellite Data' },
  { href: '/map-gallery', label: 'Map Gallery' },
  { href: '/explorer', label: 'India GIS Explorer' },
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-navy text-white">
            <Compass className="h-5 w-5 text-teal-light" />
          </div>
          <div className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-navy">ViBa Nexus</span>
            <span className="block text-[11px] font-medium text-slate-500">
              Public Geospatial Discovery
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-navy text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-navy'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/admin"
            className={`hidden items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors sm:inline-flex ${
              pathname.startsWith('/admin')
                ? 'border-teal bg-teal text-white'
                : 'border-slate-300 bg-white text-navy hover:border-teal hover:text-teal-dark'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Admin
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-surface-border bg-white px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-md px-3 py-2 text-sm font-medium ${
                    active ? 'bg-navy text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-navy"
            >
              Admin Dashboard
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
