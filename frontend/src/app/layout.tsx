import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '@/styles/globals.css';
import { SiteShell } from '@/components/layout/SiteShell';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://vibanexus.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'ViBa Nexus — Geospatial Resources. One Connected Platform.',
    template: '%s | ViBa Nexus',
  },
  description:
    'Discover, explore and access topographic maps, GIS datasets, satellite data and spatial resources — all in one platform.',
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: 'website',
    siteName: 'ViBa Nexus',
    title: 'ViBa Nexus — Geospatial Resources. One Connected Platform.',
    description:
      'Discover, explore and access topographic maps, GIS datasets, satellite data and spatial resources.',
    url: SITE_URL,
    images: [{ url: '/viba-nexus-logo-uhd.png', alt: 'ViBa Nexus' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ViBa Nexus — Geospatial Resources. One Connected Platform.',
    description:
      'Discover, explore and access topographic maps, GIS datasets, satellite data and spatial resources.',
    images: ['/viba-nexus-logo-uhd.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'ViBa Nexus',
        url: SITE_URL,
        logo: `${SITE_URL}/viba-nexus-logo-uhd.png`,
      },
      {
        '@type': 'WebSite',
        name: 'ViBa Nexus',
        url: SITE_URL,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };

  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-white font-sans text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
