'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, Search, ShieldCheck, User, X } from 'lucide-react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { getFirebaseAuth } from '@/lib/firebase';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Dropdown } from '@/components/ui/Dropdown';

const DATA_LIBRARIES_DROPDOWN = [
  { label: 'Explore All Resources', href: '/explore' },
  { label: 'Toposheet Library', href: '/toposheets' },
  { label: 'GIS Data Library', href: '/gis-data' },
  { label: 'Government Documents', href: '/government-documents' },
  { label: 'Satellite Data', href: '/satellite-data' },
  { label: 'Map Gallery', href: '/map-gallery' },
];

const PRIMARY_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/explore', label: 'Explore Resources' },
  { href: '/india-gis-explorer', label: 'India GIS Explorer' },
  { href: '/about', label: 'About Us' },
];

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [user, setUser] = useState<FirebaseUser | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, (fbUser) => setUser(fbUser));
  }, []);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = globalQuery.trim();
    setSearchOpen(false);
    setMobileOpen(false);
    router.push(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-surface-border bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Left: Brand */}
        <Link href="/" className="flex items-center gap-2 focus-visible:rounded-md">
          <span className="hidden sm:inline-flex">
            <BrandLogo size="md" />
          </span>
          <span className="inline-flex items-center gap-2 sm:hidden">
            <BrandLogo compact size="sm" />
            <span className="text-sm font-bold text-navy">
              ViBa <span className="text-teal">Nexus</span>
            </span>
          </span>
        </Link>

        {/* Center: Desktop Navigation */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          {PRIMARY_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-navy text-white'
                    : 'text-ink hover:bg-surface-muted hover:text-navy'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Dropdown label="Data Libraries" items={DATA_LIBRARIES_DROPDOWN} />
        </nav>

        {/* Right: Global Search, Auth, Admin */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Toggle global search"
            aria-expanded={searchOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-surface-border bg-white text-ink-muted hover:border-teal hover:text-navy"
          >
            <Search className="h-4 w-4" />
          </button>

          {user ? (
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-md border border-surface-border bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal"
              >
                <User className="h-3.5 w-3.5 text-teal" />
                {user.displayName || user.email || 'Profile'}
              </Link>
              <button
                type="button"
                onClick={() => {
                  const auth = getFirebaseAuth();
                  if (auth) signOut(auth);
                }}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-ink-muted hover:text-navy"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-1.5 sm:flex">
              <Link
                href="/login"
                className="rounded-md border border-surface-border bg-white px-3 py-1.5 text-xs font-medium text-navy hover:border-teal"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
              >
                Sign Up
              </Link>
            </div>
          )}

          <Link
            href="/admin"
            title="Admin Dashboard"
            className="hidden items-center gap-1 rounded-md border border-surface-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:border-teal lg:inline-flex"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-teal" />
            Admin
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-md p-2 text-ink-muted hover:bg-surface-muted hover:text-navy lg:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Global Search Bar Drawer */}
      {searchOpen ? (
        <div className="border-t border-surface-border bg-surface-muted px-4 py-3">
          <form onSubmit={handleGlobalSearch} className="mx-auto flex max-w-3xl gap-2">
            <input
              type="text"
              autoFocus
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Search toposheets, districts, GIS data, satellite imagery..."
              aria-label="Global search"
              className="flex-1 rounded-md border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:border-teal focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
            >
              Search
            </button>
          </form>
        </div>
      ) : null}

      {/* Mobile Navigation Drawer */}
      {mobileOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-surface-border bg-white px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col gap-1">
            {[
              { href: '/', label: 'Home' },
              { href: '/explore', label: 'Explore Resources' },
              { href: '/toposheets', label: 'Toposheets' },
              { href: '/gis-data', label: 'GIS Data' },
              { href: '/government-documents', label: 'Government Documents' },
              { href: '/satellite-data', label: 'Satellite Data' },
              { href: '/map-gallery', label: 'Map Gallery' },
              { href: '/india-gis-explorer', label: 'India GIS Explorer' },
              { href: '/about', label: 'About Us' },
            ].map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-md px-3 py-2 text-sm font-medium ${
                    active ? 'bg-navy text-white' : 'text-ink hover:bg-surface-muted'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 flex gap-2 border-t border-surface-border pt-2">
              {user ? (
                <Link
                  href="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-md bg-navy px-3 py-2 text-center text-sm font-medium text-white"
                >
                  My Profile
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 rounded-md border border-surface-border px-3 py-2 text-center text-sm font-medium text-navy"
                  >
                    Login
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 rounded-md bg-navy px-3 py-2 text-center text-sm font-medium text-white"
                  >
                    Sign Up
                  </Link>
                </>
              )}
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
