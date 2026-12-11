import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

const SIZE_MAP = {
  sm: 44,
  md: 56,
  lg: 72,
};

const TEXT_SIZE_MAP = {
  sm: 'text-lg',
  md: 'text-xl sm:text-2xl',
  lg: 'text-2xl sm:text-3xl',
};

export function BrandLogo({ compact = false, size = 'md', showTagline = false }: BrandLogoProps) {
  const px = SIZE_MAP[size];

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={px}
        height={Math.round(px * 0.72)}
        viewBox="13 23 76 51"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="vibaBlueGradient" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00C6FF" />
            <stop offset="55%" stopColor="#0095FF" />
            <stop offset="100%" stopColor="#0066FF" />
          </linearGradient>
        </defs>
        <polygon points="14,24 27.5,24 44.5,73 32.5,73" fill="#1E293B" />
        <polygon points="34.5,24 41.5,24 56.5,73 50.5,73" fill="#1E293B" />
        <path
          d="M44.5 24H50.5L60.2 55.5L70.5 24H76.5C83.5 24 87.5 28.8 87.5 35.5C87.5 41.2 84.2 45.4 79.2 47.4C84.8 49.4 88.2 54.4 88.2 60.8C88.2 68.5 82.5 73 74.2 73H59.5L44.5 24Z"
          fill="url(#vibaBlueGradient)"
        />
      </svg>

      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className={`${TEXT_SIZE_MAP[size]} whitespace-nowrap font-extrabold tracking-tight text-[#1E293B]`}>
            ViBa{' '}
            <span className="bg-gradient-to-r from-[#00C6FF] via-[#0095FF] to-[#0066FF] bg-clip-text font-black text-transparent">
              Nexus
            </span>
          </span>
          {showTagline ? (
            <span className="mt-1 text-xs font-medium tracking-wide text-[#64748B]">
              India&apos;s Geospatial Resource Platform
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
