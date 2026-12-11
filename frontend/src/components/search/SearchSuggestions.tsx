'use client';

import React from 'react';
import { Clock, Search } from 'lucide-react';

export const DEFAULT_SEARCH_SUGGESTIONS = [
  'Odisha Toposheet',
  'Sundargarh District Boundary',
  'India Administrative Boundary',
  'Forest Cover Data',
  'Digital Elevation Model',
  'Village Boundary SHP',
  'Satellite Imagery',
];

interface SearchSuggestionsProps {
  suggestions?: string[];
  recentSearches?: string[];
  onSelect: (value: string) => void;
}

export function SearchSuggestions({
  suggestions = DEFAULT_SEARCH_SUGGESTIONS,
  recentSearches = [],
  onSelect,
}: SearchSuggestionsProps) {
  return (
    <div className="mt-3 space-y-2.5 text-left">
      {recentSearches.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
            <Clock className="h-3 w-3" /> Recent:
          </span>
          {recentSearches.slice(0, 4).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => onSelect(item)}
              className="rounded-full border border-surface-border bg-white px-2.5 py-1 text-xs text-ink hover:border-teal hover:text-teal-dark"
            >
              {item}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
          <Search className="h-3 w-3" /> Popular:
        </span>
        {suggestions.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onSelect(item)}
            className="rounded-full border border-surface-border bg-surface-muted px-2.5 py-1 text-xs text-navy hover:border-teal hover:bg-white hover:text-teal-dark"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}
