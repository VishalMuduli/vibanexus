import { ResourceStatusListView } from '@/components/admin/ResourceStatusListView';

export default function AdminPublishedResourcesPage() {
  return (
    <ResourceStatusListView
      title="Published Resources"
      description="Verified resources currently visible in the public ViBa Nexus catalogue."
      statusFilter="published"
    />
  );
}
