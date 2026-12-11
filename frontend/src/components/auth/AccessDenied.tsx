import React from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Card } from '@/components/ui/Card';

export function AccessDenied({
  title = 'Access Denied',
  message = 'You do not have the required permissions to view this page.',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-surface-muted px-4 py-12">
      <Card className="w-full max-w-md p-8 text-center">
        <div className="flex justify-center">
          <BrandLogo size="md" />
        </div>
        <div className="mx-auto mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-navy">{title}</h1>
        <p className="mt-2 text-sm text-ink-muted">{message}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-light"
          >
            Go to Home
          </Link>
          <Link
            href="/explore"
            className="rounded-md border border-surface-border bg-white px-4 py-2 text-sm font-medium text-navy hover:border-teal"
          >
            Explore Resources
          </Link>
        </div>
      </Card>
    </div>
  );
}
