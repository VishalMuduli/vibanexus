'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { InteractiveMapPreview } from '@/components/map/InteractiveMapPreview';

export default function MapPreviewPage() {
  const params = useParams<{ resource_id: string }>();
  return <InteractiveMapPreview resourceId={params.resource_id} />;
}
