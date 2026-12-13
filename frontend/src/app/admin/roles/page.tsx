'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth, type UserRole } from '@/context/AuthContext';
import { apiClient, ApiClientError, type RoleAuditLogItem, type UserProfile } from '@/lib/api-client';

function AdminRolesContent() {
  const { user, loading: authLoading } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<RoleAuditLogItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    setError(null);
    try {
      const token = (await user.getIdToken()) || undefined;
      const [userList, auditLogs] = await Promise.all([
        apiClient.admin.listUsers(token),
        apiClient.admin.listAuditLogs(token).catch(() => []),
      ]);
      setUsers(userList);
      setLogs(auditLogs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load role management data.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRoleChange = async (targetUid: string, newRole: UserRole) => {
    setError(null);
    setStatusMsg(null);
    setUpdatingUid(targetUid);
    try {
      const token = (await user?.getIdToken()) || undefined;
      await apiClient.admin.assignUserRole(targetUid, newRole, token);
      setStatusMsg(`Updated role for ${targetUid} to ${newRole}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Role update failed.');
    } finally {
      setUpdatingUid(null);
    }
  };

  const filtered = users.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    const q = searchQuery.trim().toLowerCase();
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
            Assign <code className="font-mono">public_user</code>, <code className="font-mono">admin</code>, and{' '}
            <code className="font-mono">super_admin</code> roles via Firebase custom claims and inspect immutable role audit logs.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {statusMsg && (
        <Card className="border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{statusMsg}</Card>
      )}

      <Card className="flex flex-wrap items-center gap-3 p-4 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search users by name, email, or UID..."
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
            {loading ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                  Loading users...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-ink-muted">
                  No matching users found.
                </td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.uid}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-navy">{u.full_name || 'Unnamed User'}</p>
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
                      disabled={updatingUid === u.uid || u.uid === user?.uid}
                      onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                      aria-label={`Role for ${u.email}`}
                      className="rounded-md border border-surface-border px-2.5 py-1 text-xs disabled:opacity-50"
                    >
                      <option value="public_user">public_user</option>
                      <option value="admin">admin</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 text-sm font-semibold text-navy">Recent Role Assignment Audit Logs ({logs.length})</h2>
        {logs.length === 0 ? (
          <p className="text-xs text-ink-muted">No role changes recorded yet.</p>
        ) : (
          <div className="space-y-1.5 text-xs">
            {logs.slice(0, 20).map((l) => (
              <div key={l.audit_id} className="flex flex-wrap justify-between gap-2 rounded border border-surface-border px-3 py-2">
                <span>
                  <strong className="font-mono text-navy">{l.target_uid}</strong>: {l.previous_role} →{' '}
                  <strong className="text-teal">{l.new_role}</strong> (by <span className="font-mono">{l.changed_by_uid}</span>)
                </span>
                <span className="text-ink-muted">{new Date(l.timestamp).toLocaleString()}</span>
              </div>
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
