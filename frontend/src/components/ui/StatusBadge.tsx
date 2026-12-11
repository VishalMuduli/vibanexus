import React from 'react';

export type StatusBadgeVariant = 'navy' | 'teal' | 'neutral' | 'success' | 'warning' | 'danger';

const VARIANT_CLASSES: Record<StatusBadgeVariant, string> = {
  navy: 'bg-navy/10 text-navy border-navy/20',
  teal: 'bg-teal/10 text-teal-dark border-teal/20',
  neutral: 'bg-surface-muted text-ink-muted border-surface-border',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function StatusBadge({
  children,
  variant = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  variant?: StatusBadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

export const Badge = StatusBadge;
