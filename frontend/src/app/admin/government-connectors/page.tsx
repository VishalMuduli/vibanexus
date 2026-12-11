'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ConnectorDashboardStats } from '@/types';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

const SECTIONS = [
  { href: '/admin/government-connectors/departments', title: 'Government Departments', desc: 'Manually register and manage Central, State, District, and Local departments.' },
  { href: '/admin/government-connectors/websites', title: 'Official Websites', desc: 'Register and verify official government portal URLs.' },
  { href: '/admin/government-connectors/sources', title: 'Government Data Sources', desc: 'Configure manual sources, licences, attribution, and verification.' },
  { href: '/admin/government-connectors/resources/add', title: 'Add Resource / Upload File', desc: 'Manually add an official resource URL or upload authorized files.' },
  { href: '/admin/government-connectors/apis', title: 'Official APIs (Super Admin)', desc: 'Configure and approve official government REST APIs with server-side secrets.' },
  { href: '/admin/government-connectors/map-services', title: 'WMS / WMTS / WFS Services', desc: 'Register OGC map services and run admin-only GetCapabilities checks.' },
  { href: '/admin/government-connectors/synchronization', title: 'Synchronization History', desc: 'View audit logs of administrator-triggered API and manual sync runs.' },
];

export default function GovernmentConnectorsDashboardPage() {
  const [stats, setStats] = useState<ConnectorDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.adminConnectors.getStats();
      setStats(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load connector statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy">Government Data Connectors</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Administrator-controlled registry for official government departments, websites, APIs, WMS/WMTS services, and manual datasets.
        </p>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      {loading ? (
        <p className="text-sm text-ink-muted">Loading live database counts...</p>
      ) : (
        stats && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Departments</p>
              <p className="mt-1 text-2xl font-bold text-navy">{stats.total_departments}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Official Websites</p>
              <p className="mt-1 text-2xl font-bold text-navy">{stats.total_websites}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Configured APIs</p>
              <p className="mt-1 text-2xl font-bold text-navy">{stats.total_api_configs}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">WMS/WMTS Services</p>
              <p className="mt-1 text-2xl font-bold text-navy">{stats.total_map_services}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-ink-muted">Published Resources</p>
              <p className="mt-1 text-2xl font-bold text-teal">{stats.published_resources_count}</p>
            </Card>
          </div>
        )
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((sec) => (
          <Link key={sec.href} href={sec.href}>
            <Card className="h-full p-5 transition hover:border-teal">
              <h2 className="text-base font-semibold text-navy">{sec.title}</h2>
              <p className="mt-1.5 text-xs text-ink-muted">{sec.desc}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
