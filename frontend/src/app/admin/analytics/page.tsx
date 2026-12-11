import { Card } from '@/components/ui/Card';

export default function AdminAnalyticsDetailPage() {
  return (
    <Card className="p-6">
      <h2 className="text-base font-semibold text-navy">Catalogue Analytics</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Detailed category, format, and verification breakdowns are powered by live Firestore
        aggregations from <code className="font-mono">GET /api/v1/admin/analytics</code>.
      </p>
    </Card>
  );
}
