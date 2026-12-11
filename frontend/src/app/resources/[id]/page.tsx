import { redirect } from 'next/navigation';

export default async function ResourcesRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/resource/${id}`);
}
