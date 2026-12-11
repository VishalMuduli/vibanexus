'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { InteractiveMapPreview } from '@/components/map/InteractiveMapPreview';

export default function SatelliteDataPreviewPage() {
  const params = useParams<{ resource_id: string }>();
  return (
    <InteractiveMapPreview
      resourceId={params.resource_id}
      backHref={`/satellite-data/${params.resource_id}`}
      backLabel="Satellite Product"
    />
  );
}
