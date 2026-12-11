'use client';

import { RequireAuth } from '@/components/auth/RequireAuth';
import { Card } from '@/components/ui/Card';

export default function AdminSystemSettingsPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">System Settings (Super Admin)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Platform-wide security, CORS, and storage settings are restricted to Super Administrators.
        </p>
      </Card>
    </RequireAuth>
  );
}
