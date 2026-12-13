'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AuthProvider } from '@/context/AuthContext';
import { Header } from './Header';
import { Footer } from './Footer';
import { CustomerPopupHost } from '@/components/popups/CustomerPopupHost';

export function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith('/admin');

  return (
    <AuthProvider>
      {isAdmin ? (
        <div className="min-h-screen bg-surface-muted text-ink">{children}</div>
      ) : (
        <div className="flex min-h-screen flex-col bg-white text-ink">
          <Header />
          <CustomerPopupHost />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
      )}
    </AuthProvider>
  );
}
