'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { apiClient, ApiClientError, type RoleAuditLogItem, type UserProfile } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';

function AdminRolesContent() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<RoleAuditLogItem[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      const [userList, logs] = await Promise.all([
        apiClient.admin.listUsers(token),
        apiClient.admin.listAuditLogs(token).catch(() => []),
      ]);
      setUsers(userList);
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load role assignments.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAssignRole = async (uid: string, nextRole: 'public_user' | 'admin' | 'super_admin') => {
    setError(null);
    setNotice(null);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.admin.assignUserRole(uid, nextRole, token);
      setNotice(`Updated role for ${uid} to ${nextRole}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update user role.');
    }
  };

  const filtered = users.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${u.full_name} ${u.email} ${u.uid}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-navy">
            <Shield className="h-5 w-5 text-teal" /> Role-Based Access Control (RBAC)
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Assign <code className="font-mono">public_user</code>, <code className="font-mono">admin</code>, and <code className="font-mono">super_admin</code> roles with Firebase custom-claim synchronization and audit logging.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {notice && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</Card>
      )}

      <Card className="flex flex-wrap gap-3 p-4 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email, or UID..."
          className="min-w-[220px] flex-1 rounded-md border border-surface-border px-3 py-1.5"
        />
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filter by role"
          className="rounded-md border border-surface-border px-3 py-1.5"
        >
          <option value="">All Roles</option>
          <option value="public_user">public_user</option>
          <option value="admin">admin</option>
          <option value="super_admin">super_admin</option>
        </select>
      </Card>

      {loading ? (
        <p className="text-sm text-ink-muted">Loading users...</p>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-surface-border bg-surface-muted text-ink-muted">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Current Role</th>
                <th className="px-4 py-3 text-right">Assign Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {filtered.map((u) => (
                <tr key={u.uid}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-navy">{u.full_name}</p>
                    <p className="font-mono text-[10px] text-ink-muted">{u.uid}</p>
                  </td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">
                    <StatusBadge variant={u.role === 'super_admin' ? 'teal' : u.role === 'admin' ? 'success' : 'neutral'}>
                      {u.role}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <select
                      value={u.role}
                      disabled={u.uid === user?.uid}
                      onChange={(e) => void handleAssignRole(u.uid, e.target.value as 'public_user' | 'admin' | 'super_admin')}
                      className="rounded border border-surface-border bg-white px-2 py-1 text-xs text-navy disabled:opacity-50"
                    >
                      <option value="public_user">public_user</option>
                      <option value="admin">admin</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="p-5 text-xs">
        <h2 className="mb-3 text-sm font-semibold text-navy">Recent Role Audit Logs ({auditLogs.length})</h2>
        {auditLogs.length === 0 ? (
          <p className="text-ink-muted">No role changes recorded yet.</p>
        ) : (
          <div className="space-y-1.5 font-mono text-[11px]">
            {auditLogs.slice(0, 20).map((l) => (
              <p key={l.audit_id} className="text-ink">
                {l.timestamp.slice(0, 19).replace('T', ' ')} · {l.target_uid}: {l.previous_role} → {l.new_role} (by {l.changed_by_uid})
              </p>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export default function AdminRolesPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <AdminRolesContent />
    </RequireAuth>
  );
}
