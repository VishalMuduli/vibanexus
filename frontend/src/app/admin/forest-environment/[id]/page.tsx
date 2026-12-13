import { redirect } from 'next/navigation';

export default async function AdminForestEnvironmentDetailRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/forest-environment/${id}/versions`);
}
