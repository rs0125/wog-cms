import CareerApplicationsList from '@/components/careers/CareerApplicationsList';
import { listCareerApplications } from '@/lib/career-applications';

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  return <CareerApplicationsList {...await listCareerApplications(page)} />;
}
