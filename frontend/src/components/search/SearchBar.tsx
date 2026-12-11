'use client';

import React, { useEffect, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { SearchSuggestions } from './SearchSuggestions';

const RECENT_KEY = 'viba_nexus_recent_searches';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  placeholder?: string;
  showSuggestions?: boolean;
  aiEnabled?: boolean;
  onToggleAi?: () => void;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = 'Search toposheets, districts, villages, GIS data, satellite imagery...',
  showSuggestions = true,
  aiEnabled = false,
  onToggleAi,
}: SearchBarProps) {
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_KEY);
      if (saved) setRecentSearches(JSON.parse(saved));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  const recordSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const updated = [clean, ...recentSearches.filter((r) => r !== clean)].slice(0, 5);
    setRecentSearches(updated);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    recordSearch(value);
    onSubmit(value);
  };

  const handleSuggestionSelect = (term: string) => {
    onChange(term);
    recordSearch(term);
    onSubmit(term);
  };

  return (
    <div className="w-full">
      <form
        onSubmit={handleFormSubmit}
        role="search"
        aria-label="Search geospatial resources"
        className="flex flex-col gap-2 rounded-lg border border-surface-border bg-white p-2 shadow-sm sm:flex-row sm:items-center"
      >
        <div className="relative flex flex-1 items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-ink-muted" />
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-label="Search query"
            className="w-full rounded-md bg-transparent py-2.5 pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {value ? (
            <button
              type="button"
              onClick={() => {
                onChange('');
                onSubmit('');
              }}
              aria-label="Clear search"
              className="absolute right-2 rounded p-1 text-ink-muted hover:bg-surface-muted hover:text-navy"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {onToggleAi ? (
            <button
              type="button"
              onClick={onToggleAi}
              aria-pressed={aiEnabled}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                aiEnabled
                  ? 'border-teal bg-teal/10 text-teal-dark'
                  : 'border-surface-border bg-surface-muted text-ink-muted hover:text-navy'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Search
            </button>
          ) : null}

          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white hover:bg-navy-light"
          >
            Search
          </button>
        </div>
      </form>

      {showSuggestions ? (
        <SearchSuggestions recentSearches={recentSearches} onSelect={handleSuggestionSelect} />
      ) : null}
    </div>
  );
}
