import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { AdvancedSearchClient } from '@/components/search/AdvancedSearchClient';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export const metadata: Metadata = {
  title: 'Search Resources | ViBa Nexus',
  description:
    'Advanced geospatial search across India’s public GIS datasets, toposheets, satellite imagery, and official government documents.',
};

export default function SearchPage() {
  return (
    <Suspense fallback={<LoadingScreen message="Loading search engine..." />}>
      <AdvancedSearchClient />
    </Suspense>
  );
}
