import { ResourceStatusListView } from '@/components/admin/ResourceStatusListView';

export default function AdminPendingResourcesPage() {
  return (
    <ResourceStatusListView
      title="Pending Verification Resources"
      description="Resources submitted and awaiting administrator review."
      statusFilter="pending_verification"
    />
  );
}
