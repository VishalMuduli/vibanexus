import React from 'react';
import { StatusBadge, type StatusBadgeVariant } from './StatusBadge';

export function Badge({
  children,
  variant = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  variant?: StatusBadgeVariant;
  className?: string;
}) {
  return (
    <StatusBadge variant={variant} className={className}>
      {children}
    </StatusBadge>
  );
}
