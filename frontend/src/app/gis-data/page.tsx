import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'GIS Data Library | ViBa Nexus',
  description:
    'Browse administrative boundaries, forest boundaries, road/rail networks, rivers, elevation, and environmental GIS datasets in SHP, GeoJSON, KML, KMZ, and GeoTIFF.',
};

const GIS_SUBCATEGORIES = [
  'Administrative Boundaries',
  'State Boundaries',
  'District Boundaries',
  'Sub-District Boundaries',
  'Village Boundaries',
  'Forest Boundaries',
  'Land Use / Land Cover',
  'Road Network',
  'Railway Network',
  'River and Water Bodies',
  'Elevation Data',
  'Infrastructure Data',
  'Environmental Data',
];

export default function GisDataPage() {
  return (
    <CataloguePageShell
      title="GIS Data Library"
      subtitle="Discover vector and raster geospatial datasets in SHP, GeoJSON, KML, KMZ, GeoTIFF, and CSV formats."
      fixedCategory="gis_data"
      breadcrumbLabel="GIS Data"
      subcategories={GIS_SUBCATEGORIES}
    />
  );
}
