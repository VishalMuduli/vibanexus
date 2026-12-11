'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type {
  CatalogueResource,
  GovernmentSource,
  PaginationMeta,
  ResourceCategory,
  ResourceFormat,
} from '@/types';
import { SearchBar } from '@/components/search/SearchBar';
import { FilterPanel } from '@/components/search/FilterPanel';
import { ResourceCard } from '@/components/cards/ResourceCard';
import { Pagination } from '@/components/ui/Pagination';
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Breadcrumb } from '@/components/ui/Breadcrumb';

interface ResourceCatalogueViewProps {
  title: string;
  subtitle: string;
  fixedCategory?: ResourceCategory;
  enableAISearch?: boolean;
  initialQuery?: string;
  subcategories?: string[];
  breadcrumbLabel?: string;
  extraControls?: React.ReactNode;
}

export function ResourceCatalogueView({
  title,
  subtitle,
  fixedCategory,
  enableAISearch = true,
  initialQuery = '',
  subcategories,
  breadcrumbLabel,
  extraControls,
}: ResourceCatalogueViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') || initialQuery);
  const [useAi, setUseAi] = useState(false);
  const [category, setCategory] = useState<string>(
    fixedCategory || searchParams.get('category') || ''
  );
  const [selectedFormat, setSelectedFormat] = useState<string>(
    (searchParams.get('format') || '').toUpperCase()
  );
  const [selectedSource, setSelectedSource] = useState<string>(searchParams.get('source') || '');
  const [stateFilter, setStateFilter] = useState<string>(searchParams.get('state') || '');
  const [sortBy, setSortBy] = useState<'updated_at' | 'title' | 'source_agency'>(
    (searchParams.get('sort') as 'updated_at' | 'title' | 'source_agency') || 'updated_at'
  );
  const [page, setPage] = useState<number>(Math.max(1, Number(searchParams.get('page') || 1)));

  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [sources, setSources] = useState<GovernmentSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listSources(true)
      .then(setSources)
      .catch(() => setSources([]));
  }, []);

  const syncUrlParams = useCallback(
    (overrides?: Partial<Record<string, string | number>>) => {
      const sp = new URLSearchParams();
      const nextQ = overrides?.q !== undefined ? String(overrides.q) : query;
      const nextCat = overrides?.category !== undefined ? String(overrides.category) : category;
      const nextFmt = overrides?.format !== undefined ? String(overrides.format) : selectedFormat;
      const nextSrc = overrides?.source !== undefined ? String(overrides.source) : selectedSource;
      const nextState = overrides?.state !== undefined ? String(overrides.state) : stateFilter;
      const nextSort = overrides?.sort !== undefined ? String(overrides.sort) : sortBy;
      const nextPage = overrides?.page !== undefined ? Number(overrides.page) : page;

      if (nextQ.trim()) sp.set('q', nextQ.trim());
      if (!fixedCategory && nextCat) sp.set('category', nextCat);
      if (nextFmt) sp.set('format', nextFmt);
      if (nextSrc) sp.set('source', nextSrc);
      if (nextState.trim()) sp.set('state', nextState.trim());
      if (nextSort !== 'updated_at') sp.set('sort', nextSort);
      if (nextPage > 1) sp.set('page', String(nextPage));

      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [category, fixedCategory, page, pathname, query, router, selectedFormat, selectedSource, sortBy, stateFilter]
  );

  const fetchCatalogue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const effectiveCategory = fixedCategory || (category as ResourceCategory) || undefined;
      const combinedQuery = [query.trim(), stateFilter.trim()].filter(Boolean).join(' ');
      if (useAi && combinedQuery.length >= 2) {
        const aiRes = await apiClient.aiSearch(combinedQuery, 20);
        setResources(aiRes.matching_resources);
        setMeta({
          page: 1,
          page_size: 20,
          total_items: aiRes.matching_resources.length,
          total_pages: 1,
        });
      } else {
        const res = await apiClient.listResources({
          q: combinedQuery || undefined,
          category: effectiveCategory,
          file_format: (selectedFormat as ResourceFormat) || undefined,
          source_id: selectedSource || undefined,
          sort_by: sortBy,
          sort_order: sortBy === 'title' ? 'asc' : 'desc',
          page,
          page_size: 12,
        });
        setResources(res.items);
        setMeta(res.meta);
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to reach ViBa Nexus API.';
      setError(msg);
      setResources([]);
    } finally {
      setLoading(false);
    }
  }, [category, fixedCategory, page, query, selectedFormat, selectedSource, sortBy, stateFilter, useAi]);

  useEffect(() => {
    fetchCatalogue();
  }, [fetchCatalogue]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {breadcrumbLabel ? (
        <div className="mb-3">
          <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: breadcrumbLabel }]} />
        </div>
      ) : null}

      <div className="mb-6">
        <h1>{title}</h1>
        <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>
      </div>

      {subcategories && subcategories.length > 0 ? (
        <div className="mb-5 flex flex-wrap gap-1.5">
          {subcategories.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => {
                setQuery(sub);
                setPage(1);
                syncUrlParams({ q: sub, page: 1 });
              }}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                query.toLowerCase() === sub.toLowerCase()
                  ? 'border-teal bg-teal text-white'
                  : 'border-surface-border bg-white text-ink hover:border-teal hover:text-teal-dark'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mb-6 space-y-3">
        <SearchBar
          value={query}
          onChange={setQuery}
          onSubmit={(qVal) => {
            setPage(1);
            syncUrlParams({ q: qVal, page: 1 });
          }}
          aiEnabled={useAi}
          onToggleAi={enableAISearch ? () => setUseAi((prev) => !prev) : undefined}
        />

        <div className="flex flex-col gap-3">
          <FilterPanel
            category={category}
            onCategoryChange={(val) => {
              setCategory(val);
              setPage(1);
              syncUrlParams({ category: val, page: 1 });
            }}
            hideCategoryFilter={Boolean(fixedCategory)}
            fileFormat={selectedFormat}
            onFileFormatChange={(val) => {
              setSelectedFormat(val);
              setPage(1);
              syncUrlParams({ format: val, page: 1 });
            }}
            sourceId={selectedSource}
            onSourceIdChange={(val) => {
              setSelectedSource(val);
              setPage(1);
              syncUrlParams({ source: val, page: 1 });
            }}
            sortBy={sortBy}
            onSortByChange={(val) => {
              setSortBy(val);
              syncUrlParams({ sort: val });
            }}
            sources={sources}
          />

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
                syncUrlParams({ state: e.target.value, page: 1 });
              }}
              placeholder="Filter by State / District (e.g. Odisha, Sundargarh)"
              aria-label="Filter by state or district"
              className="w-full rounded-md border border-surface-border bg-white px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-teal focus:outline-none sm:w-72"
            />
            {extraControls}
          </div>
        </div>
      </div>

      {error ? (
        <div className="mb-6">
          <ErrorMessage message={error} onRetry={fetchCatalogue} />
        </div>
      ) : null}

      {loading ? (
        <LoadingSkeleton count={6} />
      ) : resources.length === 0 ? (
        <EmptyState
          title="No resources are currently available for this filter"
          description="ViBa Nexus retrieves records exclusively from the Central Resource Catalogue and never fabricates placeholder datasets. Adjust your filters or register official resources in the Admin Console."
          action={
            <Link
              href="/admin/resources"
              className="inline-flex items-center rounded-md bg-teal px-4 py-2 text-sm font-medium text-white hover:bg-teal-dark"
            >
              Manage Catalogue in Admin
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resources.map((item) => (
              <ResourceCard key={item.id} resource={item} />
            ))}
          </div>

          {meta ? (
            <Pagination
              page={meta.page}
              totalPages={meta.total_pages}
              totalItems={meta.total_items}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                syncUrlParams({ page: nextPage });
              }}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
