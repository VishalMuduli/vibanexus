import type { MetadataRoute } from 'next';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://vibanexus.vercel.app').replace(/\/$/, '');
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000/api/v1').replace(/\/$/, '');

  const staticRoutes = [
    '',
    '/explore',
    '/toposheets',
    '/gis-data',
    '/satellite-data',
    '/map-gallery',
    '/india-gis-explorer',
    '/categories',
    '/formats',
    '/about',
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '' ? 'daily' : 'weekly',
    priority: route === '' ? 1.0 : 0.8,
  }));

  try {
    const resp = await fetch(`${apiBase}/public/seo/sitemap-entries`, {
      next: { revalidate: 300 },
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        resources?: Array<{ resource_id: string; url: string; last_modified?: string }>;
        categories?: Array<{ slug: string }>;
        formats?: Array<{ slug: string }>;
      };
      const seen = new Set(entries.map((e) => e.url));

      for (const cat of data.categories || []) {
        const u = `${siteUrl}/categories/${encodeURIComponent(cat.slug)}`;
        if (!seen.has(u)) {
          seen.add(u);
          entries.push({ url: u, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 });
        }
      }
      for (const fmt of data.formats || []) {
        const u = `${siteUrl}/formats/${encodeURIComponent(fmt.slug)}`;
        if (!seen.has(u)) {
          seen.add(u);
          entries.push({ url: u, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.7 });
        }
      }
      for (const res of data.resources || []) {
        const u = res.url.startsWith('http') ? res.url : `${siteUrl}/resource/${res.resource_id}`;
        if (!seen.has(u)) {
          seen.add(u);
          entries.push({
            url: u,
            lastModified: res.last_modified ? new Date(res.last_modified) : new Date(),
            changeFrequency: 'weekly',
            priority: 0.8,
          });
        }
      }
    }
  } catch {
    // Fallback to static public routes when backend is unavailable at build/runtime
  }

  return entries;
}
