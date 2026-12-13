'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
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
  placeholder = 'Search KML/KMZ, Shapefiles, GeoJSON, GeoPackage, DEM, GeoTIFF, CAD/DXF, and maps...',
  showSuggestions = true,
  aiEnabled = false,
  onToggleAi,
}: SearchBarProps) {
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [autocomplete, setAutocomplete] = useState<string[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(RECENT_KEY);
      if (saved) setRecentSearches(JSON.parse(saved));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Debounced autocomplete suggestions from /api/v1/search/suggestions
  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setAutocomplete([]);
      setActiveIndex(-1);
      return;
    }
    const timer = setTimeout(() => {
      apiClient
        .getSuggestions(trimmed, 6)
        .then((items) => {
          setAutocomplete(items);
          setDropdownOpen(items.length > 0);
        })
        .catch(() => setAutocomplete([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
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
    setDropdownOpen(false);
    recordSearch(value);
    onSubmit(value);
  };

  const handleSelect = (term: string) => {
    onChange(term);
    setDropdownOpen(false);
    recordSearch(term);
    onSubmit(term);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!dropdownOpen || autocomplete.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % autocomplete.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? autocomplete.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      handleSelect(autocomplete[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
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
            onFocus={() => {
              if (autocomplete.length > 0) setDropdownOpen(true);
            }}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label="Search query"
            aria-autocomplete="list"
            aria-expanded={dropdownOpen}
            className="w-full rounded-md bg-transparent py-2.5 pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {value ? (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setAutocomplete([]);
                setDropdownOpen(false);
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

      {/* Autocomplete Suggestions Dropdown */}
      {dropdownOpen && autocomplete.length > 0 ? (
        <ul
          role="listbox"
          className="absolute z-40 mt-1 w-full rounded-lg border border-surface-border bg-white py-1 shadow-md"
        >
          {autocomplete.map((item, idx) => (
            <li key={item}>
              <button
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                onClick={() => handleSelect(item)}
                className={`flex w-full items-center gap-2 px-4 py-2 text-left text-sm ${
                  idx === activeIndex ? 'bg-surface-muted text-teal-dark' : 'text-ink hover:bg-surface-muted'
                }`}
              >
                <Search className="h-3.5 w-3.5 text-ink-muted" />
                {item}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {showSuggestions ? (
        <SearchSuggestions recentSearches={recentSearches} onSelect={handleSelect} />
      ) : null}
    </div>
  );
}
