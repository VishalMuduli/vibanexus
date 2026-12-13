import type { Metadata } from 'next';
import { GisDataLibraryClient } from '@/components/gis/GisDataLibraryClient';

export const metadata: Metadata = {
  title: 'GIS Data Library | ViBa Nexus',
  description:
    'Discover verified Shapefile, GeoJSON, GeoPackage, KML/KMZ, DEM, and GeoTIFF geospatial datasets on ViBa Nexus.',
};

export default function GisDataPage() {
  return <GisDataLibraryClient />;
}
