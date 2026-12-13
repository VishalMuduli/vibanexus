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
import type { CatalogueResource } from '@/types';
import { SearchBar } from '@/components/search/SearchBar';
import { CategoryCard } from '@/components/cards/CategoryCard';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { IndiaGisMap } from '@/components/map/IndiaGisMap';

const CATEGORY_CARDS = [
  {
    href: '/categories/kml-kmz',
    title: 'KML / KMZ Files',
    description: 'Keyhole Markup Language vector overlays, placemarks, and spatial packages.',
    icon: Map,
  },
  {
    href: '/categories/shapefiles',
    title: 'Shapefiles',
    description: 'ESRI Shapefile vector datasets (.shp, .shx, .dbf, .prj) for GIS workflows.',
    icon: Database,
  },
  {
    href: '/categories/geojson',
    title: 'GeoJSON & GeoPackage',
    description: 'Web-ready GeoJSON feature collections and OGC GeoPackage (.gpkg) databases.',
    icon: FileText,
  },
  {
    href: '/satellite',
    title: 'DEM & GeoTIFF Rasters',
    description: 'Digital Elevation Models (DEM), GeoTIFF imagery, and spatial raster layers.',
    icon: Satellite,
  },
  {
    href: '/map-gallery',
    title: 'PDF & Image Maps',
    description: 'High-resolution PDF maps, PNG/JPG cartographic exports, and CAD/DXF files.',
    icon: Layers,
  },
  {
    href: '/explorer',
    title: 'GIS Map Explorer',
    description: 'Interactive Leaflet map to inspect GeoJSON, KML/KMZ, and WMS spatial layers.',
    icon: Globe2,
  },
];

const WHY_VIBA_FEATURES = [
  {
    title: 'Centralized Resource Discovery',
    description: 'Search across curated private GIS datasets and spatial packages from one unified platform.',
    icon: Compass,
  },
  {
    title: 'Multi-Format Spatial Library',
    description: 'Access KML/KMZ, Shapefiles, GeoJSON, GeoPackage, DEM, GeoTIFF, CAD/DXF, and coordinate data.',
    icon: Database,
  },
  {
    title: 'GIS Format Inspection',
    description: 'Native inspection and metadata extraction for vector, raster, and CAD spatial files.',
    icon: Layers,
  },
  {
    title: 'Interactive Map Previews',
    description: 'Preview spatial extents and vector layers directly in the browser before downloading.',
    icon: Globe2,
  },
  {
    title: 'Verified Rights & Licensing',
    description: 'Every resource is privately curated with clear licensing, metadata, and access permissions.',
    icon: ShieldCheck,
  },
  {
    title: 'AI-Assisted Search',
    description: 'Natural-language query understanding and intelligent spatial resource classification.',
    icon: Sparkles,
  },
];

export default function HomePage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [featuredResources, setFeaturedResources] = useState<CatalogueResource[]>([]);
  const [loadingResources, setLoadingResources] = useState(true);

  useEffect(() => {
    apiClient
      .getFeaturedResources(6)
      .then(setFeaturedResources)
      .catch(() => setFeaturedResources([]))
      .finally(() => setLoadingResources(false));
  }, []);

  const handleHeroSearch = (q: string) => {
    const trimmed = q.trim();
    router.push(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <div className="bg-white">
      {/* A. Hero Section */}
      <section className="border-b border-surface-border bg-white">
        <div className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6 sm:py-20 lg:px-8">
          <StatusBadge variant="teal">Private GIS Resource Platform</StatusBadge>
          <h1 className="mt-4 text-[30px] font-bold tracking-tight text-navy sm:text-[36px]">
            Private GIS Resources. One Connected Platform.
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-base text-ink-muted">
            Discover, preview, and download curated KML/KMZ, Shapefiles, GeoJSON, GeoPackage,
            DEM, GeoTIFF, and spatial datasets — all in one place.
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
              Browse privately managed geospatial collections by format and mapping purpose.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORY_CARDS.map((card) => (
              <CategoryCard key={card.href} {...card} />
            ))}
          </div>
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
              description="ViBa Nexus displays only verified, authorized GIS resources. Published datasets will appear here once added and verified."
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
                Preview spatial datasets using interactive Leaflet mapping. Inspect GeoJSON,
                KML/KMZ, Shapefile metadata, or overlay OGC WMS/WMTS layers with live coordinate
                readout.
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
              Built for GIS analysts, urban planners, engineers, and researchers seeking reliable
              access to privately curated spatial data.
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
