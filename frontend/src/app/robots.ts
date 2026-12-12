import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://vibanexus.vercel.app').replace(/\/$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/explore', '/toposheets', '/gis-data', '/satellite-data', '/map-gallery', '/categories', '/formats', '/resource/', '/about'],
        disallow: ['/admin', '/api', '/profile', '/account-settings', '/kyc', '/dashboard', '/login', '/register'],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
