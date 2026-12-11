'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient, ApiClientError } from '@/lib/api-client';
import type { ApiConfigRecord } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

export default function AdminApisPage() {
  const [items, setItems] = useState<ApiConfigRecord[]>([]);
  const [apiName, setApiName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [documentationUrl, setDocumentationUrl] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [endpointPath, setEndpointPath] = useState('');
  const [apiKeySecret, setApiKeySecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await apiClient.adminConnectors.listApis());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load API configurations.');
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
      await apiClient.adminConnectors.createApi({
        api_name: apiName.trim(),
        department_name: departmentName.trim(),
        documentation_url: documentationUrl.trim(),
        base_url: baseUrl.trim(),
        endpoint_path: endpointPath.trim(),
        auth_method: apiKeySecret.trim() ? 'api_key_header' : 'none',
        api_key_secret: apiKeySecret.trim() || undefined,
      });
      setApiName('');
      setDepartmentName('');
      setDocumentationUrl('');
      setBaseUrl('');
      setEndpointPath('');
      setApiKeySecret('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create API configuration (Super Admin required).');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveAndEnable = async (api: ApiConfigRecord) => {
    setError(null);
    try {
      await apiClient.adminConnectors.updateApi(api.api_id, {
        enabled: true,
        approved_for_execution: true,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Approval requires Super Admin.');
    }
  };

  const handleSync = async (apiId: string) => {
    setError(null);
    try {
      await apiClient.adminConnectors.syncApi(apiId);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Synchronization failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-navy">Official Government API Configurations</h1>
        <Link href="/admin/government-connectors" className="text-xs font-medium text-teal hover:underline">
          Back to Connectors
        </Link>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-navy">Configure Official API (Super Admin Only)</h2>
        <form onSubmit={handleCreate} className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <input
            type="text"
            required
            value={apiName}
            onChange={(e) => setApiName(e.target.value)}
            placeholder="API Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            required
            value={departmentName}
            onChange={(e) => setDepartmentName(e.target.value)}
            placeholder="Department Name *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={documentationUrl}
            onChange={(e) => setDocumentationUrl(e.target.value)}
            placeholder="Official API Docs URL *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="url"
            required
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="API Base URL (https://...) *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="text"
            required
            value={endpointPath}
            onChange={(e) => setEndpointPath(e.target.value)}
            placeholder="Endpoint Path (e.g. /resource/...) *"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <input
            type="password"
            value={apiKeySecret}
            onChange={(e) => setApiKeySecret(e.target.value)}
            placeholder="API Key / Token (stored server-side only)"
            className="rounded-md border border-surface-border px-3 py-2"
          />
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving...' : 'Save API Config'}
          </Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState title="No Official APIs Configured" description="Configure an authorized government API endpoint above." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">API Name</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Approval</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {items.map((api) => (
                <tr key={api.api_id}>
                  <td className="px-4 py-3 font-medium text-navy">{api.api_name}</td>
                  <td className="px-4 py-3 font-mono text-[11px]">{api.base_url}{api.endpoint_path}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={api.approved_for_execution ? 'success' : 'neutral'}>
                      {api.approved_for_execution ? 'Approved' : 'Pending Approval'}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      {!api.approved_for_execution && (
                        <Button size="sm" variant="outline" onClick={() => void handleApproveAndEnable(api)}>
                          Approve & Enable
                        </Button>
                      )}
                      {api.approved_for_execution && (
                        <Button size="sm" onClick={() => void handleSync(api.api_id)}>
                          Trigger Sync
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
