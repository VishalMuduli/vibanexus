'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { InteractiveMapPreview } from '@/components/map/InteractiveMapPreview';

export default function ToposheetPreviewPage() {
  const params = useParams<{ sheet_id: string }>();
  return (
    <InteractiveMapPreview
      resourceId={params.sheet_id}
      backHref={`/toposheets/${params.sheet_id}`}
      backLabel="Toposheet Details"
    />
  );
}
