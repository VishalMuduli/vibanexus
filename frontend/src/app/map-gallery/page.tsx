import type { Metadata } from 'next';
import { MapGalleryClient } from '@/components/map-gallery/MapGalleryClient';

export const metadata: Metadata = {
  title: 'Map Gallery | ViBa Nexus',
  description:
    'Explore verified interactive maps, thematic maps, administrative atlases, and GIS map layouts from official geospatial sources.',
};

export default function MapGalleryPage() {
  return <MapGalleryClient />;
}
