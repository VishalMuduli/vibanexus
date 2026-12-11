import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-ink-muted">
      {items.map((item, idx) => (
        <React.Fragment key={item.label}>
          {idx > 0 ? <ChevronRight className="h-3.5 w-3.5 text-slate-400" /> : null}
          {item.href ? (
            <Link href={item.href} className="hover:text-teal-dark hover:underline">
              {item.label}
            </Link>
          ) : (
            <span className="font-medium text-navy">{item.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
