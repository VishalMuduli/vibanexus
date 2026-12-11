import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Toposheet Library | ViBa Nexus',
  description:
    'Discover Survey of India Open Series Maps (OSM) and topographic sheets organized by state, district, sheet number, scale, and publication year.',
};

const TOPOSHEET_FILTERS = ['1:50,000', '1:25,000', '1:250,000', 'Open Series Map', 'PDF', 'TIFF'];

export default function ToposheetsPage() {
  return (
    <CataloguePageShell
      title="Toposheet Library"
      subtitle="Search Survey of India topographic sheets by state, district, survey sheet number, scale, series, edition, and publication year."
      fixedCategory="toposheet"
      breadcrumbLabel="Toposheets"
      subcategories={TOPOSHEET_FILTERS}
    />
  );
}
