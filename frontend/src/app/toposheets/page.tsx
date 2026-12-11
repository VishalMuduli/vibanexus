import type { Metadata } from 'next';
import { ToposheetsLibraryClient } from '@/components/toposheets/ToposheetsLibraryClient';

export const metadata: Metadata = {
  title: 'Toposheet Library | ViBa Nexus',
  description:
    'Discover Survey of India Open Series Maps (OSM) and topographic sheets by sheet number, scale, series, state, district, or coordinates.',
};

export default function ToposheetsPage() {
  return <ToposheetsLibraryClient />;
}
