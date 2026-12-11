import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ResourceForm } from '@/components/admin/ResourceForm';

export default function AddResourcePage() {
  return (
    <div className="space-y-4">
      <Link
        href="/admin/resources"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-dark hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Resource Catalogue
      </Link>
      <h2 className="text-xl font-bold text-navy">Add New Catalogue Resource</h2>
      <ResourceForm mode="create" />
    </div>
  );
}
