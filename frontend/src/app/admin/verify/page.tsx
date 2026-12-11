'use client';

import React, { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import type { CatalogueResource, DownloadVerificationResult } from '@/types';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

export default function AdminVerifyPage() {
  const [resources, setResources] = useState<CatalogueResource[]>([]);
  const [lastResult, setLastResult] = useState<DownloadVerificationResult | null>(null);

  const load = () => {
    apiClient
      .listResources({ page: 1, page_size: 50 })
      .then((res) => setResources(res.items))
      .catch(() => setResources([]));
  };

  useEffect(() => {
    load();
  }, []);

  const handleVerify = async (id: string) => {
    const res = await apiClient.admin.verifyResource(id, 'dev-admin-token');
    setLastResult(res);
    load();
  };

  return (
    <div className="space-y-4">
      {lastResult ? (
        <Card className="border-teal/40 bg-teal/5 p-4 text-xs text-navy">
          <strong>Verification Result:</strong> {lastResult.message} ({lastResult.checked_url})
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-surface-border px-5 py-4">
          <h2 className="text-base font-semibold text-navy">Verify Official Download Links</h2>
          <p className="text-xs text-slate-500">
            Runs a live HTTP HEAD/GET check; resources are only marked verified when the remote server confirms 2xx/3xx.
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {resources.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No resources in catalogue yet.</p>
          ) : (
            resources.map((r) => (
              <div key={r.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-navy">{r.title}</p>
                  <p className="text-xs text-slate-500">{r.original_url}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={r.verification_status === 'verified' ? 'success' : 'warning'}>
                    {r.verification_status}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => handleVerify(r.id)}
                    className="rounded-md bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy-light"
                  >
                    Verify Now
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
