import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Explore Resources | ViBa Nexus',
  description:
    'Search and filter verified private GIS datasets, vector layers, satellite imagery, and spatial resources.',
};

export default function ExplorePage() {
  return (
    <CataloguePageShell
      title="Explore All Geospatial Resources"
      subtitle="Search, filter by state, agency, format, or licence, and sort verified public geospatial resources."
      breadcrumbLabel="Explore Resources"
      enableAISearch
    />
  );
}
