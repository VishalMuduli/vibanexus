'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/Card';

export default function AdminGovDocConnectorsPage() {
  return (
    <div className="space-y-4">
      <Link href="/admin/government-documents" className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Documents
      </Link>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-navy">Document Source Synchronization & Connectors</h2>
        <p className="mt-2 text-sm text-ink-muted">
          Automated connectors only run for officially documented APIs or RSS feeds without bypassing
          login, CAPTCHA, or rate limits. Where automated feeds are unavailable, use{' '}
          <Link href="/admin/government-documents/import" className="font-medium text-teal-dark hover:underline">
            Admin Metadata Import
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
