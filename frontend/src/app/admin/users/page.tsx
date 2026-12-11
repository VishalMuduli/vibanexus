import { Card } from '@/components/ui/Card';

export default function AdminUsersPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">User Management</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Authentication and role-based access (<code className="font-mono">admin: true</code> custom
        claims) are managed through Firebase Authentication.
      </p>
    </Card>
  );
}
