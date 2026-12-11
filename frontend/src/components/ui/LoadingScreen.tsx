import React from 'react';
import { BrandLogo } from './BrandLogo';

export function LoadingScreen({ message = 'Loading ViBa Nexus...' }: { message?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center bg-white px-4">
      <BrandLogo size="lg" />
      <p className="mt-4 text-sm font-medium text-ink-muted">{message}</p>
    </div>
  );
}
