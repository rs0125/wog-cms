import 'server-only';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';

export async function listCareerApplications(rawPage?: string) {
  await requireUser();
  const page = rawPage && /^[1-9]\d{0,4}$/.test(rawPage) ? Math.min(Number(rawPage), 10000) : 1;
  const rows = await prisma.careerApplication.findMany({
    select: { id: true, name: true, email: true, phoneNumber: true, note: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 25, take: 26,
  });
  return { applications: rows.slice(0, 25), page, hasNext: rows.length > 25 };
}
