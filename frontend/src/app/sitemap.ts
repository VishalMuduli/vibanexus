import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://vibanexus.in';
  const routes = [
    '',
    '/explore',
    '/toposheets',
    '/gis-data',
    '/government-documents',
    '/satellite-data',
    '/map-gallery',
    '/india-gis-explorer',
    '/about',
    '/login',
    '/register',
  ];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '' ? 'daily' : 'weekly',
    priority: route === '' ? 1.0 : 0.8,
  }));
}
