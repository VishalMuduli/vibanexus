'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/Card';

export default function AdminSatelliteConnectorsPage() {
  return (
    <div className="space-y-4">
      <Link href="/admin/satellite-data" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Satellite Data
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">ISRO Bhuvan & Satellite Connectors</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Satellite connectors only query officially documented OGC WMS/WMTS endpoints or APIs.
          Use <Link href="/admin/satellite-data/import" className="font-medium text-teal-dark hover:underline">Metadata Import</Link> for
          authorized scene catalogues.
        </p>
      </Card>
    </div>
  );
}
