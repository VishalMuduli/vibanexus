import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Globe2, Database, FileCheck2 } from 'lucide-react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';

export const metadata: Metadata = {
  title: 'About Us | ViBa Nexus',
  description:
    'Learn about ViBa Nexus — a private GIS resource discovery and download platform for independently managed spatial datasets.',
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'About Us' }]} />
      </div>

      <h1>About ViBa Nexus</h1>
      <p className="mt-3 text-base leading-relaxed text-ink-muted">
        ViBa Nexus is an independent, privately operated GIS resource discovery and download
        platform. It enables researchers, engineers, urban planners, and geospatial professionals
        to discover, preview, and download curated spatial datasets, vector layers, raster imagery,
        and cartographic resources from one unified platform.
      </p>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <Card className="p-6">
          <Globe2 className="h-6 w-6 text-teal" />
          <h2 className="mt-3 text-lg font-semibold text-navy">Mission & Vision</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            To streamline spatial data workflows by providing a reliable, searchable, and
            standards-compliant private GIS resource library with clear licensing and metadata.
          </p>
        </Card>

        <Card className="p-6">
          <Database className="h-6 w-6 text-teal" />
          <h2 className="mt-3 text-lg font-semibold text-navy">Platform Objectives</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Provide unified search across KML/KMZ, Shapefiles, GeoJSON, GeoPackage, DEM, GeoTIFF,
            CAD/DXF, and PDF/image maps with interactive Leaflet previews and GIS format inspection.
          </p>
        </Card>
      </div>

      <section id="transparency" className="mt-10 space-y-4">
        <h2>Data Quality & Integrity</h2>
        <Card className="p-6 text-sm leading-relaxed text-ink-muted">
          <ul className="space-y-2.5">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              <span>
                <strong className="text-navy">Curated & Verified:</strong> ViBa Nexus publishes only
                verified private GIS resources that we have the rights and authorization to
                distribute.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              <span>
                <strong className="text-navy">Verified Availability:</strong> Downloadable files
                undergo integrity and availability checks before being made available to subscribers.
              </span>
            </li>
          </ul>
        </Card>
      </section>

      <section id="attribution" className="mt-10 space-y-3">
        <h2>Licensing & Independent Operation</h2>
        <p className="text-sm leading-relaxed text-ink-muted">
          ViBa Nexus is a privately operated technology platform and is not affiliated with,
          endorsed by, or connected to any government agency. Every catalogued resource includes its
          licensing terms, spatial metadata, and usage permissions.
        </p>
      </section>

      <section id="contact" className="mt-10 rounded-lg border border-surface-border bg-surface-muted p-6">
        <h2 className="text-lg font-semibold text-navy">Contact & Support</h2>
        <p className="mt-1 text-sm text-ink-muted">
          To report a broken download or inquire about private GIS resource publishing, visit the{' '}
          <Link href="/explore" className="font-medium text-teal-dark hover:underline">
            Explore Catalogue
          </Link>{' '}
          or contact the ViBa Nexus platform team.
        </p>
      </section>
    </div>
  );
}
