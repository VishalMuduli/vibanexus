import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

const SIZE_MAP = {
  sm: 32,
  md: 38,
  lg: 48,
};

export function BrandLogo({ compact = false, size = 'md', showTagline = false }: BrandLogoProps) {
  const px = SIZE_MAP[size];

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="0.75"
          y="0.75"
          width="38.5"
          height="38.5"
          rx="8"
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="1.5"
        />
        {/* Geographical globe network rings */}
        <circle
          cx="20"
          cy="20"
          r="14"
          stroke="#0F9D92"
          strokeWidth="1.5"
          strokeDasharray="3 2"
        />
        <ellipse
          cx="20"
          cy="20"
          rx="7.5"
          ry="14"
          stroke="#0F9D92"
          strokeWidth="1.15"
          opacity="0.5"
        />
        <line x1="6" y1="20" x2="34" y2="20" stroke="#0F9D92" strokeWidth="1.15" opacity="0.5" />

        {/* Distinctive VB Monogram */}
        <path
          d="M10.5 13L15.2 26.5L19.8 13"
          stroke="#173B65"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M22.2 13V26.5H26.4C28.5 26.5 29.8 25.2 29.8 23.3C29.8 21.7 28.8 20.5 27.1 20.1C28.4 19.7 29.2 18.7 29.2 17.2C29.2 15.1 27.8 13 25.9 13H22.2Z"
          stroke="#173B65"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* GIS coordinate node */}
        <circle cx="31.5" cy="10.5" r="2.2" fill="#0F9D92" />
      </svg>

      {!compact ? (
        <span className="flex flex-col leading-tight">
          <span className="text-base font-bold tracking-tight text-navy">
            ViBa <span className="text-teal">Nexus</span>
          </span>
          {showTagline ? (
            <span className="text-[11px] font-medium text-ink-muted">
              India&apos;s Geospatial Resource Platform
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
