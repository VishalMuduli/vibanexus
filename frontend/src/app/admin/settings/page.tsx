import { Card } from '@/components/ui/Card';

export default function AdminSettingsPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">Platform Settings</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Environment-driven configuration for CORS, Firebase Storage buckets, and GIS upload limits.
      </p>
    </Card>
  );
}
