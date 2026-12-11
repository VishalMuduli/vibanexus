import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Explore Resources | ViBa Nexus',
  description:
    'Search and filter verified Indian government GIS datasets, topographic maps, satellite imagery, and official documents.',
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
