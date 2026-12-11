import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Satellite Data | ViBa Nexus',
  description:
    'Discover ISRO Bhuvan resources, Landsat, Sentinel, Digital Elevation Models (DEM), and Land Use / Land Cover satellite datasets.',
};

const SATELLITE_SUBCATEGORIES = [
  'ISRO Satellite Data',
  'Bhuvan Resources',
  'Landsat',
  'Sentinel',
  'Digital Elevation Models',
  'Land Use / Land Cover',
  'Satellite Image Services',
];

export default function SatelliteDataPage() {
  return (
    <CataloguePageShell
      title="Satellite Data"
      subtitle="Publicly accessible satellite imagery, Digital Elevation Models (DEM), LULC products, and OGC image services."
      fixedCategory="satellite_data"
      breadcrumbLabel="Satellite Data"
      subcategories={SATELLITE_SUBCATEGORIES}
    />
  );
}
