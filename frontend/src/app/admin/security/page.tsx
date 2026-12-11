'use client';

import React, { useEffect, useState } from 'react';
import { apiClient, type RoleAuditLogItem } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';

function AdminSecurityContent() {
  const [logs, setLogs] = useState<RoleAuditLogItem[]>([]);

  useEffect(() => {
    apiClient.admin.listAuditLogs().then(setLogs).catch(() => setLogs([]));
  }, []);

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-navy">Administrative Role Audit Logs</h2>
      <DataTable
        data={logs}
        rowKey={(l) => l.audit_id}
        emptyMessage="No role changes logged yet."
        columns={[
          { key: 'target', header: 'Target UID', render: (l) => <span className="font-mono text-xs">{l.target_uid}</span> },
          { key: 'prev', header: 'Previous Role', render: (l) => <StatusBadge>{l.previous_role}</StatusBadge> },
          { key: 'next', header: 'New Role', render: (l) => <StatusBadge variant="teal">{l.new_role}</StatusBadge> },
          { key: 'actor', header: 'Changed By', render: (l) => <span className="font-mono text-xs">{l.changed_by_uid}</span> },
          { key: 'time', header: 'Timestamp', render: (l) => new Date(l.timestamp).toLocaleString('en-IN') },
        ]}
      />
    </div>
  );
}

export default function AdminSecurityPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <AdminSecurityContent />
    </RequireAuth>
  );
}
