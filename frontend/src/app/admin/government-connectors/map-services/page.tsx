'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { MapServiceRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminMapServicesPage() {
  const [items, setItems] = useState<MapServiceRecord[]>([]);
  const [serviceName, setServiceName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [officialSourceUrl, setOfficialSourceUrl] = useState('');
  const [serviceEndpoint, setServiceEndpoint] = useState('');
  const [serviceType, setServiceType] = useState('WMS');
  const [layerIdentifier, setLayerIdentifier] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listMapServices());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load map services.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.adminConnectors.createMapService({
        service_name: serviceName.trim(),
        department_name: departmentName.trim(),
        official_source_url: officialSourceUrl.trim(),
        service_endpoint: serviceEndpoint.trim(),
        service_type: serviceType,
        layer_identifier: layerIdentifier.trim(),
      });
      setServiceName('');
      setDepartmentName('');
      setOfficialSourceUrl('');
      setServiceEndpoint('');
      setLayerIdentifier('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to register map service.');
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Operation failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">WMS, WMTS & WFS Service Management</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Register Official Map Service</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <input
            type="text"
            required
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
            placeholder="Service Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            required
            value={departmentName}
            onChange={(e) => setDepartmentName(e.target.value)}
            placeholder="Government Department *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={officialSourceUrl}
            onChange={(e) => setOfficialSourceUrl(e.target.value)}
            placeholder="Official Source URL *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={serviceEndpoint}
            onChange={(e) => setServiceEndpoint(e.target.value)}
            placeholder="OGC Service Endpoint URL *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <select
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value)}
            className="rounded-md border border-surface-border px-3 py-2"
          >
            <option value="WMS">WMS</option>
            <option value="WMTS">WMTS</option>
            <option value="WFS">WFS</option>
            <option value="VECTOR_TILE">Vector Tile Service</option>
          </select>
          <input
            type="text"
            required
            value={layerIdentifier}
            onChange={(e) => setLayerIdentifier(e.target.value)}
            placeholder="Layer Identifier *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Registering...' : 'Register Map Service'}
          </Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState title="No Map Services Registered" description="Register an official WMS/WMTS/WFS endpoint above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Layer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((svc) => (
                <tr key={svc.service_id}>
                  <td className="px-4 py-3 font-medium text-navy">{svc.service_name}</td>
                  <td className="px-4 py-3">{svc.service_type}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{svc.layer_identifier}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={svc.is_published ? 'success' : 'neutral'}>
                      {svc.is_published ? 'Published' : svc.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void runAction(() => apiClient.adminConnectors.inspectMapService(svc.service_id))}
                      >
                        Inspect Capabilities
                      </Button>
                      {!svc.is_published && (
                        <Button
                          size="sm"
                          onClick={() => void runAction(() => apiClient.adminConnectors.verifyMapService(svc.service_id))}
                        >
                          Verify & Publish
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
