import React from 'react';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-surface-border bg-white shadow-sm ${className}`}>
      {children}
    </div>
  );
}
