'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { MapExportRecord } from '@/types';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminMapExportsPage() {
  const [exportsList, setExportsList] = useState<MapExportRecord[]>([]);

  useEffect(() => {
    apiClient.admin.maps.listExports().then(setExportsList).catch(() => setExportsList([]));
  }, []);

  return (
    <div className="space-y-4">
      <Link href="/admin/map-gallery" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Map Gallery
      </Link>
      <DataTable
        data={exportsList}
        rowKey={(e) => e.export_id}
        emptyMessage="No map export jobs recorded yet."
        columns={[
          { key: 'id', header: 'Export ID', render: (e) => <span className="font-mono text-xs">{e.export_id}</span> },
          { key: 'map', header: 'Map ID', render: (e) => e.map_id },
          { key: 'fmt', header: 'Format', render: (e) => <StatusBadge variant="navy">{e.export_format}</StatusBadge> },
          {
            key: 'status',
            header: 'Status',
            render: (e) => (
              <StatusBadge variant={e.status === 'completed' ? 'success' : 'warning'}>
                {e.status}
              </StatusBadge>
            ),
          },
          { key: 'msg', header: 'Message', render: (e) => <span className="text-xs text-ink-muted">{e.message || 'N/A'}</span> },
        ]}
      />
    </div>
  );
}
