import type { Metadata } from 'next';
import { SatelliteLibraryClient } from '@/components/satellite/SatelliteLibraryClient';

export const metadata: Metadata = {
  title: 'Satellite Data Library | ViBa Nexus',
  description:
    'Discover ISRO Bhuvan satellite imagery, DEMs, SAR data, and Earth observation remote sensing products.',
};

export default function SatelliteDataPage() {
  return <SatelliteLibraryClient />;
}
