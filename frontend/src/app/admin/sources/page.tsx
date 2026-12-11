'use client';

import React, { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import type { GovernmentSource } from '@/types';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export default function AdminSourcesPage() {
  const [sources, setSources] = useState<GovernmentSource[]>([]);

  useEffect(() => {
    apiClient.listSources(false).then(setSources).catch(() => setSources([]));
  }, []);

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-surface-border px-5 py-4">
        <h2 className="text-base font-semibold text-navy">Centralized Government Sources</h2>
        <p className="text-xs text-slate-500">
          Add new government departments via <code className="font-mono">POST /api/v1/admin/sources</code> without code changes.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">Agency</th>
              <th className="px-5 py-3">Connector</th>
              <th className="px-5 py-3">Portal URL</th>
              <th className="px-5 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sources.map((src) => (
              <tr key={src.id}>
                <td className="px-5 py-3 font-medium text-navy">{src.name}</td>
                <td className="px-5 py-3 font-mono text-xs text-slate-600">{src.connector_key}</td>
                <td className="px-5 py-3 text-xs text-teal-dark">
                  <a href={src.portal_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    {src.portal_url}
                  </a>
                </td>
                <td className="px-5 py-3">
                  <Badge variant={src.is_active ? 'success' : 'neutral'}>
                    {src.is_active ? 'Active' : 'Inactive'}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
