'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Search, ShieldCheck } from 'lucide-react';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { GovSourceRecord } from '@/types';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function GovernmentSourcesDirectoryPage() {
  const [sources, setSources] = useState<GovSourceRecord[]>([]);
  const [q, setQ] = useState('');
  const [level, setLevel] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.governmentDirectory.listSources({
        q: q.trim() || undefined,
        government_level: level || undefined,
        state: stateFilter.trim() || undefined,
      });
      setSources(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load government sources.');
    } finally {
      setLoading(false);
    }
  }, [q, level, stateFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void load();
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Government Sources' }]} />
      </div>

      <div className="mb-6">
        <h1>Government Sources Directory</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">
          Verified official government departments, portals, map services, and data repositories registered and approved by ViBa Nexus administrators.
        </p>
      </div>

      <Card className="mb-6 p-4">
        <form onSubmit={handleSearch} className="grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search department or source name..."
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            aria-label="Government Level"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          >
            <option value="">All Government Levels</option>
            <option value="central">Central Government</option>
            <option value="state">State Government</option>
            <option value="district">District Administration</option>
            <option value="local">Local Body</option>
          </select>
          <input
            type="text"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            placeholder="State (e.g. Odisha)"
            className="rounded-md border border-surface-border px-3 py-2 text-xs"
          />
          <Button type="submit" size="sm">
            <Search className="mr-1.5 h-3.5 w-3.5" /> Filter Sources
          </Button>
        </form>
      </Card>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading verified government sources...</p>
      ) : sources.length === 0 ? (
        <EmptyState
          title="No Published Government Sources Yet"
          description="Only administrator-verified and published government sources appear here. No fabricated or unverified sources are displayed."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sources.map((src) => (
            <Card key={src.source_id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-navy">{src.source_name}</h2>
                  <StatusBadge variant="success">
                    <ShieldCheck className="mr-1 h-3 w-3" /> Verified
                  </StatusBadge>
                </div>
                <p className="mt-1 text-xs font-medium text-teal">{src.department_name}</p>
                {src.description && (
                  <p className="mt-2 line-clamp-3 text-xs text-ink-muted">{src.description}</p>
                )}
                <div className="mt-3 space-y-1 text-[11px] text-ink-muted">
                  <p>Level: {src.government_level.toUpperCase()} · Coverage: {src.geographic_coverage}</p>
                  <p>Access: {src.access_method.replace(/_/g, ' ')}</p>
                  <p>Licence: {src.licence || 'Licence information not verified'}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-surface-border pt-3 text-xs">
                <Link href={`/government-sources/${src.source_id}`} className="font-medium text-navy hover:text-teal">
                  View Source Details
                </Link>
                <a
                  href={src.official_website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-teal hover:underline"
                >
                  Official Site <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
