'use server';

import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { careersContentSchema, publishedCareersSchema, careersFieldErrors, type CareersSaveResult } from '@/lib/careers-schema';

export async function saveCareers(_prev: CareersSaveResult | undefined, form: FormData): Promise<CareersSaveResult> {
  await requireUser();
  const intent = String(form.get('intent') ?? 'draft');
  if (!['draft', 'publish'].includes(intent)) return { ok: false, error: 'Unknown save action.' };
  const expected = String(form.get('expectedUpdatedAt') ?? '');
  if (expected !== 'new' && (!expected || !Number.isFinite(Date.parse(expected)))) return { ok: false, error: 'Reload this page before saving.' };
  let content: unknown;
  try { content = JSON.parse(String(form.get('content') ?? '')); }
  catch { return { ok: false, error: 'Could not read the careers content.' }; }
  const parsed = (intent === 'publish' ? publishedCareersSchema : careersContentSchema).safeParse(content);
  if (!parsed.success) return { ok: false, error: 'Check the highlighted fields, then try saving again.', fieldErrors: careersFieldErrors(parsed.error.issues) };
  try {
    const data = { draftContent: parsed.data, ...(intent === 'publish' ? { publishedContent: parsed.data } : {}) };
    if (expected === 'new') {
      await prisma.careersPage.create({ data: { slug: 'careers', ...data } });
    } else {
      const { count } = await prisma.careersPage.updateMany({ where: { slug: 'careers', updatedAt: new Date(expected) }, data });
      if (count !== 1) return { ok: false, error: 'This page changed after you opened it. Reload before saving so you do not overwrite another edit.' };
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return { ok: false, error: 'This page was created in another tab. Reload before saving.' };
    console.error('[careers] save failed');
    return { ok: false, error: 'Could not save this page. Your edits are still here; please try again.' };
  }
  redirect(`/careers?saved=${intent}`);
}
