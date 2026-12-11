import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Map Gallery | ViBa Nexus',
  description:
    'Explore thematic maps, regional atlases, and reference cartography from official Indian government portals.',
};

const GALLERY_CATEGORIES = [
  'Thematic Maps',
  'Administrative Atlases',
  'Hydrology & Watershed',
  'Forest & Ecology',
  'Infrastructure & Transport',
];

export default function MapGalleryPage() {
  return (
    <CataloguePageShell
      title="Map Gallery"
      subtitle="Curated thematic maps, atlases, and cartographic previews with verified source attribution."
      fixedCategory="map_gallery"
      breadcrumbLabel="Map Gallery"
      subcategories={GALLERY_CATEGORIES}
    />
  );
}
