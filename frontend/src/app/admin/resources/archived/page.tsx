import { ResourceStatusListView } from '@/components/admin/ResourceStatusListView';

export default function AdminArchivedResourcesPage() {
  return (
    <ResourceStatusListView
      title="Archived Resources"
      description="Historical or retired catalogue resources retained for audit traceability."
      statusFilter="archived"
    />
  );
}
