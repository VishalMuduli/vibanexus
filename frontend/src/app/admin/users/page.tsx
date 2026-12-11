'use client';

import React, { useEffect, useState } from 'react';
import { apiClient, ApiClientError, type UserProfile } from '@/lib/api-client';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ErrorMessage } from '@/components/ui/ErrorMessage';

function AdminUsersContent() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadUsers = () => {
    setError(null);
    apiClient.admin
      .listUsers()
      .then(setUsers)
      .catch((err) => {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load users.');
      });
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleRoleChange = async (uid: string, role: 'public_user' | 'admin' | 'super_admin') => {
    setError(null);
    try {
      await apiClient.admin.assignUserRole(uid, role);
      loadUsers();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Role update failed.');
    }
  };

  return (
    <div className="space-y-4">
      {error ? <ErrorMessage message={error} onRetry={loadUsers} /> : null}
      <DataTable
        data={users}
        rowKey={(u) => u.uid}
        emptyMessage="No user profiles recorded yet."
        columns={[
          { key: 'name', header: 'Name', render: (u) => u.full_name || 'Unnamed' },
          { key: 'email', header: 'Email', render: (u) => u.email },
          {
            key: 'verified',
            header: 'Email Verified',
            render: (u) => (
              <StatusBadge variant={u.email_verified ? 'success' : 'warning'}>
                {u.email_verified ? 'Verified' : 'Pending'}
              </StatusBadge>
            ),
          },
          {
            key: 'role',
            header: 'Role',
            render: (u) => (
              <select
                value={u.role}
                onChange={(e) =>
                  handleRoleChange(u.uid, e.target.value as 'public_user' | 'admin' | 'super_admin')
                }
                aria-label={`Role for ${u.email}`}
                className="rounded-md border border-surface-border bg-white px-2 py-1 text-xs font-medium text-navy"
              >
                <option value="public_user">public_user</option>
                <option value="admin">admin</option>
                <option value="super_admin">super_admin</option>
              </select>
            ),
          },
        ]}
      />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <AdminUsersContent />
    </RequireAuth>
  );
}
