'use server';

import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listingHubSchema } from '@/lib/listing-hubs';

export async function updateListingHub(_previous: string | undefined, form: FormData): Promise<string | undefined> {
  await requireUser();
  const parsed = listingHubSchema.safeParse({
    ...Object.fromEntries(['path', 'kind', 'name', 'seoTitle', 'h1', 'metaDescription', 'contentLine',
      'faqQuestion', 'faqAnswer', 'status'].map(key => [key, String(form.get(key) ?? '')])),
    alternateNames: [...new Set(String(form.get('alternateNames') ?? '').split('\n').map(name => name.trim()).filter(Boolean))],
  });
  if (!parsed.success) return parsed.error.issues.map(issue => issue.message).join(' ');
  const expected = String(form.get('expectedUpdatedAt') ?? '');
  if (!expected || !Number.isFinite(Date.parse(expected))) return 'Reload this page before saving.';
  const { path, kind, ...data } = parsed.data;
  try {
    const result = await prisma.listingHub.updateMany({
      where: { path, kind, updatedAt: new Date(expected) }, data,
    });
    if (result.count !== 1) return 'This header changed after you opened it. Reload to see the latest copy.';
  } catch {
    return 'The header could not be saved. Please try again.';
  }
  redirect(`/listing-hubs?path=${encodeURIComponent(path)}&saved=1`);
}
