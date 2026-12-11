import React from 'react';
import Link from 'next/link';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/Card';

interface CategoryCardProps {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

export function CategoryCard({ href, title, description, icon: Icon }: CategoryCardProps) {
  return (
    <Link href={href} className="group block">
      <Card className="flex h-full flex-col justify-between p-5 transition-all group-hover:border-teal group-hover:shadow-md">
        <div>
          <div className="inline-flex rounded-lg bg-surface-muted p-2.5 text-navy ring-1 ring-surface-border group-hover:bg-teal/10 group-hover:text-teal-dark">
            <Icon className="h-5 w-5" />
          </div>
          <h3 className="mt-3.5 text-base font-semibold text-navy group-hover:text-teal-dark">
            {title}
          </h3>
          <p className="mt-1 text-sm text-ink-muted">{description}</p>
        </div>
        <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-dark">
          Explore <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Card>
    </Link>
  );
}
