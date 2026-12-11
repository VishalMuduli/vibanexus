import React from 'react';
import Link from 'next/link';
import { BrandLogo } from '@/components/ui/BrandLogo';

export function Footer() {
  return (
    <footer className="border-t border-surface-border bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-1">
            <BrandLogo size="md" />
            <p className="mt-3 text-xs leading-relaxed text-ink-muted">
              Centralized public GIS, mapping, and government geospatial resource discovery
              platform for India. Every dataset preserves original agency attribution and licences.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-navy">Platform</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              <li><Link href="/about" className="hover:text-teal-dark">About ViBa Nexus</Link></li>
              <li><Link href="/explore" className="hover:text-teal-dark">Explore Resources</Link></li>
              <li><Link href="/india-gis-explorer" className="hover:text-teal-dark">India GIS Explorer</Link></li>
              <li><Link href="/map-gallery" className="hover:text-teal-dark">Map Gallery</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-navy">Resources</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              <li><Link href="/toposheets" className="hover:text-teal-dark">Toposheets</Link></li>
              <li><Link href="/gis-data" className="hover:text-teal-dark">GIS Data</Link></li>
              <li><Link href="/satellite-data" className="hover:text-teal-dark">Satellite Data</Link></li>
              <li><Link href="/government-documents" className="hover:text-teal-dark">Government Documents</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-navy">Information</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-muted">
              <li><Link href="/about#transparency" className="hover:text-teal-dark">Data Transparency</Link></li>
              <li><Link href="/about#attribution" className="hover:text-teal-dark">Copyright & Licensing</Link></li>
              <li><Link href="/#sources" className="hover:text-teal-dark">Government Sources</Link></li>
              <li><Link href="/about#contact" className="hover:text-teal-dark">Contact Us</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-surface-border pt-6 text-xs text-ink-muted sm:flex-row">
          <p>&copy; {new Date().getFullYear()} ViBa Nexus. Open Public Geospatial Discovery.</p>
          <p>Official government datasets remain the property of their respective agencies.</p>
        </div>
      </div>
    </footer>
  );
}
