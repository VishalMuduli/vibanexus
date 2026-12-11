import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import '@/styles/globals.css';
import { SiteShell } from '@/components/layout/SiteShell';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ViBa Nexus — India’s Geospatial Resources. One Connected Platform.',
  description:
    'Discover, explore and access topographic maps, GIS datasets, satellite data and government resources from across India — all in one place.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="bg-white font-sans text-ink antialiased">
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
