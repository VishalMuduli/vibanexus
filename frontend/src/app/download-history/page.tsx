'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, type DownloadRecordItem } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';

function DownloadHistoryContent() {
  const [records, setRecords] = useState<DownloadRecordItem[]>([]);

  useEffect(() => {
    apiClient.downloads.history().then(setRecords).catch(() => setRecords([]));
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-4">
        <Breadcrumb
          items={[
            { label: 'Home', href: '/' },
            { label: 'Profile', href: '/profile' },
            { label: 'Download History' },
          ]}
        />
      </div>
      <h1>Download History</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">
        Genuine download attempts and confirmed outcomes recorded for your account.
      </p>

      <DataTable
        data={records}
        rowKey={(r) => r.download_id}
        emptyMessage="No download history recorded for your account yet."
        columns={[
          {
            key: 'resource',
            header: 'Resource',
            render: (r) => (
              <Link href={`/resource/${r.resource_id}`} className="font-medium text-navy hover:text-teal-dark">
                {r.resource_id}
              </Link>
            ),
          },
          { key: 'format', header: 'Format', render: (r) => <StatusBadge variant="navy">{r.file_format}</StatusBadge> },
          { key: 'source', header: 'Origin', render: (r) => r.download_source },
          {
            key: 'status',
            header: 'Status',
            render: (r) => (
              <StatusBadge variant={r.download_status === 'completed' ? 'success' : 'neutral'}>
                {r.download_status}
              </StatusBadge>
            ),
          },
          {
            key: 'date',
            header: 'Date',
            render: (r) => new Date(r.timestamp).toLocaleString('en-IN'),
          },
        ]}
      />
    </div>
  );
}

export default function DownloadHistoryPage() {
  return (
    <RequireAuth>
      <DownloadHistoryContent />
    </RequireAuth>
  );
}
