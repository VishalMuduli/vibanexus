import type { Metadata } from 'next';
import { GovDocsLibraryClient } from '@/components/documents/GovDocsLibraryClient';

export const metadata: Metadata = {
  title: 'Government Documents Library | ViBa Nexus',
  description:
    'Discover verified Indian government notifications, circulars, orders, gazettes, reports, and official guidelines.',
};

export default function GovernmentDocumentsPage() {
  return <GovDocsLibraryClient />;
}
