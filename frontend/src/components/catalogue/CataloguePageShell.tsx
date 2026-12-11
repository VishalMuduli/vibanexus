import React, { Suspense } from 'react';
import { ResourceCatalogueView } from './ResourceCatalogueView';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import type { ResourceCategory } from '@/types';

interface CataloguePageShellProps {
  title: string;
  subtitle: string;
  fixedCategory?: ResourceCategory;
  enableAISearch?: boolean;
  initialQuery?: string;
  subcategories?: string[];
  breadcrumbLabel?: string;
  extraControls?: React.ReactNode;
}

export function CataloguePageShell(props: CataloguePageShellProps) {
  return (
    <Suspense fallback={<LoadingScreen message="Loading resource catalogue..." />}>
      <ResourceCatalogueView {...props} />
    </Suspense>
  );
}
