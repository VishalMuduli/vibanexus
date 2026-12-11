import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Globe2, Database, FileCheck2 } from 'lucide-react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';

export const metadata: Metadata = {
  title: 'About Us | ViBa Nexus',
  description:
    'Learn about ViBa Nexus — platform objectives, mission, data transparency principles, and official government source attribution.',
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'About Us' }]} />
      </div>

      <h1>About ViBa Nexus</h1>
      <p className="mt-3 text-base leading-relaxed text-ink-muted">
        ViBa Nexus is a centralized public GIS, mapping, and government geospatial resource
        discovery platform for India. It enables researchers, planners, students, and citizens to
        discover, preview, and access publicly available geospatial datasets, topographic maps,
        satellite imagery, and official documents from one unified portal.
      </p>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <Card className="p-6">
          <Globe2 className="h-6 w-6 text-teal" />
          <h2 className="mt-3 text-lg font-semibold text-navy">Mission & Vision</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            To simplify discovery of India&apos;s public geospatial infrastructure by unifying
            fragmented portals into a transparent, searchable, and standards-compliant GIS discovery
            platform.
          </p>
        </Card>

        <Card className="p-6">
          <Database className="h-6 w-6 text-teal" />
          <h2 className="mt-3 text-lg font-semibold text-navy">Platform Objectives</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Provide unified search across topographic sheets, vector GIS layers, satellite products,
            and official publications with interactive Leaflet previews and OGC/GIS format inspection.
          </p>
        </Card>
      </div>

      <section id="transparency" className="mt-10 space-y-4">
        <h2>Data Transparency & Integrity</h2>
        <Card className="p-6 text-sm leading-relaxed text-ink-muted">
          <ul className="space-y-2.5">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              <span>
                <strong className="text-navy">No Fabricated Data:</strong> ViBa Nexus never generates
                synthetic government datasets or presents unverified sources as official records.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
              <span>
                <strong className="text-navy">Verified Availability:</strong> Download links are
                marked verified only when confirmed by an actual HTTP response from the official
                source.
              </span>
            </li>
          </ul>
        </Card>
      </section>

      <section id="attribution" className="mt-10 space-y-3">
        <h2>Government Source Attribution</h2>
        <p className="text-sm leading-relaxed text-ink-muted">
          ViBa Nexus is an independent discovery platform and does not claim official partnership
          with any government agency. Every catalogued resource retains its original agency name,
          source URL, file format, and applicable licence (such as GODL or agency-specific terms).
        </p>
      </section>

      <section id="contact" className="mt-10 rounded-lg border border-surface-border bg-surface-muted p-6">
        <h2 className="text-lg font-semibold text-navy">Contact & Contributions</h2>
        <p className="mt-1 text-sm text-ink-muted">
          To report a broken official link or suggest a public government geospatial portal, visit
          the <Link href="/explore" className="font-medium text-teal-dark hover:underline">Explore Catalogue</Link> or
          contact the platform administrator configured for your deployment.
        </p>
      </section>
    </div>
  );
}
