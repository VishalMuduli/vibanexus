import type { Metadata } from 'next';
import { CataloguePageShell } from '@/components/catalogue/CataloguePageShell';

export const metadata: Metadata = {
  title: 'Government Documents | ViBa Nexus',
  description:
    'Access official government notifications, circulars, guidelines, gazette documents, and geospatial survey publications.',
};

const DOC_SUBCATEGORIES = [
  'Government Notifications',
  'Circulars',
  'Guidelines',
  'Reports',
  'Gazette Documents',
  'GIS Publications',
  'Environmental Reports',
  'Forest-related Documents',
  'Planning Documents',
  'Survey Publications',
];

export default function GovernmentDocumentsPage() {
  return (
    <CataloguePageShell
      title="Government Documents"
      subtitle="Official notifications, circulars, guidelines, reports, gazette documents, and GIS publications with department and licence metadata."
      fixedCategory="government_document"
      breadcrumbLabel="Government Documents"
      subcategories={DOC_SUBCATEGORIES}
    />
  );
}
