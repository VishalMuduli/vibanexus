'use client';

import { RequireAuth } from '@/components/auth/RequireAuth';
import { Card } from '@/components/ui/Card';

export default function AdminAiSettingsPage() {
  return (
    <RequireAuth allowedRoles={['super_admin']}>
      <Card className="p-6">
        <h2 className="text-base font-semibold text-navy">AI / LLM Configuration (Super Admin)</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Provider-independent AI settings are stored server-side and never exposed to public clients.
        </p>
      </Card>
    </RequireAuth>
  );
}
