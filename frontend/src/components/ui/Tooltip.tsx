import React from 'react';

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: React.ReactNode;
}) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded bg-navy px-2.5 py-1 text-[11px] font-medium text-white shadow-sm group-hover:block"
      >
        {content}
      </span>
    </span>
  );
}
