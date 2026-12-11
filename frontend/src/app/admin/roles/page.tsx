'use client';

import { RequireAuth } from '@/components/auth/RequireAuth';
import { Card } from '@/components/ui/Card';

export default function AdminRolesPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">Role-Based Access Control (RBAC)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Roles (<code className="font-mono">public_user</code>, <code className="font-mono">admin</code>,{' '}
          <code className="font-mono">super_admin</code>) are enforced via Firebase custom claims and FastAPI
          token verification. Manage individual assignments in User Management.
        </p>
      </Card>
    </RequireAuth>
  );
}
