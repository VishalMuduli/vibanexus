'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Compass,
  Database,
  FileText,
  Globe2,
  Layers,
  Map,
  Satellite,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { CatalogueResource, GovernmentSource } from '@/types';
import { SearchBar } from '@/components/search/SearchBar';
import { CategoryCard } from '@/components/cards/CategoryCard';
import { SourceCard } from '@/components/cards/SourceCard';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';

const CATEGORY_CARDS = [
  {
    href: '/toposheets',
    title: 'Toposheet Library',
    description: 'Open Series Maps (OSM) and topographic reference sheets across India.',
    icon: Map,
  },
  {
    href: '/gis-data',
    title: 'GIS Data Library',
    description: 'Vector boundaries, watersheds, and OGC services (SHP, GeoJSON, KML, WMS).',
    icon: Database,
  },
  {
    href: '/documents',
    title: 'Government Documents',
    description: 'Official geospatial reports, forest assessments, and policy publications.',
    icon: FileText,
  },
  {
    href: '/satellite',
    title: 'Satellite Data',
    description: 'Earth observation imagery, Digital Elevation Models (DEM), and GeoTIFFs.',
    icon: Satellite,
  },
  {
    href: '/map-gallery',
    title: 'Map Gallery',
    description: 'Thematic atlases, cartographic posters, and regional reference maps.',
    icon: Layers,
  },
  {
    href: '/explorer',
    title: 'India GIS Explorer',
    description: 'Interactive Leaflet map to inspect GeoJSON, KML/KMZ, and WMS layers.',
    icon: Globe2,
  },
];

const WHY_VIBA_FEATURES = [
  {
    title: 'Centralized Resource Discovery',
    description: 'Search across national and state geospatial catalogues from one unified portal.',
    icon: Compass,
  },
  {
    title: 'Multiple Government Data Sources',
    description: 'Connected to Survey of India, ISRO Bhuvan, Bharat Maps, Data.gov.in, FSI, and India-WRIS.',
    icon: Database,
  },
  {
    title: 'GIS Format Support',
    description: 'Native inspection and metadata extraction for KML, KMZ, SHP, GeoJSON, WMS/WMTS, and GeoTIFF.',
    icon: Layers,
  },
  {
    title: 'Interactive Map Previews',
    description: 'Preview spatial extents and vector layers directly in the browser before downloading.',
    icon: Globe2,
  },
  {
    title: 'Source & Licence Transparency',
    description: 'Every record preserves original agency attribution, official URL, and applicable licence.',
    icon: ShieldCheck,
  },
  {
    title: 'AI-Assisted Search',
    description: 'Provider-independent natural-language query understanding and resource classification.',
    icon: Sparkles,
  },
];

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [featuredResources, setFeaturedResources] = useState<CatalogueResource[]>([]);
  const [loadingResources, setLoadingResources] = useState(true);

  useEffect(() => {
    apiClient
      .listSources(true)
      .then(setSources)
      .catch(() => setSources([]));

    apiClient
      .listResources({ page: 1, page_size: 6, sort_by: 'updated_at', sort_order: 'desc' })
      .then((res) => setFeaturedResources(res.items))
      .catch(() => setFeaturedResources([]))
      .finally(() => setLoadingResources(false));
  }, []);

  const handleHeroSearch = (q: string) => {
    const trimmed = q.trim();
    router.push(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  };

  return (
    <div className="bg-white">
      {/* A. Hero Section */}
      <section className="border-b border-surface-border bg-white">
        <div className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6 sm:py-20 lg:px-8">
          <StatusBadge variant="teal">National Public Geospatial Discovery</StatusBadge>
          <h1 className="mt-4 text-[30px] font-bold tracking-tight text-navy sm:text-[36px]">
            India&apos;s Geospatial Resources. One Connected Platform.
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base text-ink-muted">
            Discover, explore and access topographic maps, GIS datasets, satellite data and
            government resources from across India — all in one place.
          </p>

          <div className="mx-auto mt-8 max-w-3xl">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              onSubmit={handleHeroSearch}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/explore"
              className="inline-flex items-center gap-2 rounded-md bg-teal px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-dark"
            >
              Explore Resources <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/explorer"
              className="inline-flex items-center gap-2 rounded-md border border-surface-border bg-white px-5 py-2.5 text-sm font-medium text-navy hover:border-teal hover:text-teal-dark"
            >
              Open India GIS Explorer
            </Link>
          </div>
        </div>
      </section>

      {/* B. Resource Categories */}
      <section className="border-b border-surface-border bg-surface-muted py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <h2>Resource Categories</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Browse curated public geospatial collections by data type and mapping purpose.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORY_CARDS.map((card) => (
              <CategoryCard key={card.href} {...card} />
            ))}
          </div>
        </div>
      </section>

      {/* C. Explore by Government Source */}
      <section id="sources" className="border-b border-surface-border bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2>Explore by Government Source</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Official Indian agencies and open-data portals registered centrally in ViBa Nexus.
              </p>
            </div>
            <Link href="/explore" className="text-sm font-semibold text-teal-dark hover:underline">
              Browse all sources &rarr;
            </Link>
          </div>

          {sources.length === 0 ? (
            <EmptyState
              title="Connecting to Government Source Registry"
              description="Start the FastAPI backend to load the centrally registered official government agencies."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sources.map((src) => (
                <SourceCard key={src.id} source={src} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* D. Featured Resources */}
      <section className="border-b border-surface-border bg-surface-muted py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2>Featured Resources</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Genuine verified records from the ViBa Nexus central resource catalogue.
              </p>
            </div>
            <Link href="/explore" className="text-sm font-semibold text-teal-dark hover:underline">
              View all resources &rarr;
            </Link>
          </div>

          {loadingResources ? (
            <LoadingSkeleton count={3} />
          ) : featuredResources.length === 0 ? (
            <EmptyState
              title="No catalogue resources published yet"
              description="ViBa Nexus displays only verified, genuine government records. Use the Admin Dashboard to register or sync official resources."
              action={
                <Link
                  href="/admin/resources"
                  className="inline-flex items-center rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
                >
                  Open Admin Catalogue
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featuredResources.map((res) => (
                <ResourceCard key={res.id} resource={res} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* E. India GIS Explorer Preview */}
      <section className="border-b border-surface-border bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <StatusBadge variant="navy">Interactive Web GIS</StatusBadge>
              <h2 className="mt-3">India GIS Explorer</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                Preview spatial datasets across India using open-source Leaflet mapping. Inspect
                GeoJSON, KML/KMZ, Shapefile metadata, or overlay OGC WMS/WMTS layers from official
                government map servers with live coordinate readout.
              </p>
              <div className="mt-5">
                <Link
                  href="/explorer"
                  className="inline-flex items-center gap-2 rounded-md bg-teal px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-dark"
                >
                  Explore Map <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
            <div className="lg:col-span-3">
              <IndiaGisMap />
            </div>
          </div>
        </div>
      </section>

      {/* F. Why ViBa Nexus? */}
      <section id="why-viba" className="bg-surface-muted py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 max-w-2xl">
            <h2>Why ViBa Nexus?</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Built for researchers, urban planners, students, and civic technologists seeking
              transparent access to India&apos;s public geospatial infrastructure.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_VIBA_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-lg border border-surface-border bg-white p-5 shadow-sm"
                >
                  <div className="inline-flex rounded-md bg-teal/10 p-2 text-teal-dark">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-navy">{feat.title}</h3>
                  <p className="mt-1 text-sm text-ink-muted">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
