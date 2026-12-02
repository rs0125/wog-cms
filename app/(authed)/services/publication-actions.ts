'use server';

import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { deployHookUrl } from '@/lib/deploy';
import { requestSiteBuild, type SiteBuildResult } from '@/lib/site-build';
import { SERVICE_SLUGS } from '@/lib/service-schema';
import { inspectServicePublication, servicePublicationVersion, type ServicePublicationResult } from '@/lib/service-publication';

const inputSchema = z.object({ enabled: z.boolean(), expectedVersion: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
class PublicationError extends Error {}

export async function setServicePublication(input: { enabled: boolean; expectedVersion: string }): Promise<ServicePublicationResult> {
  await requireUser();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Reload the Services page before publishing.' };
  const hook = deployHookUrl();
  if (!hook.ok) return { ok: false, error: hook.error };
  const { enabled, expectedVersion } = parsed.data;
  try {
    const outcome = await prisma.$transaction(async tx => {
      const rows = await tx.servicePage.findMany({
        where: { slug: { in: SERVICE_SLUGS } },
        select: { slug: true, draftContent: true, publishedContent: true, updatedAt: true },
      });
      if (servicePublicationVersion(rows) !== expectedVersion) throw new PublicationError('Service pages changed after you opened this screen. Reload to review the latest content.');
      const draft = inspectServicePublication(rows);
      if (enabled && !draft.complete) return { ok: false as const, error: 'Complete the required content on every service page before publishing. Optional fields may be left blank.', issues: draft.issues };
      if (enabled) {
        const related = [...new Set(draft.pages.flatMap(page => page.related))];
        if (related.length) {
          const blogs = await tx.blog.findMany({ where: { slug: { in: related } }, select: { slug: true } });
          const missing = related.filter(slug => !blogs.some(blog => blog.slug === slug));
          if (missing.length) throw new PublicationError(`Update the missing related-blog selections before publishing: ${missing.join(', ')}.`);
        }
      }
      for (const row of rows) {
        const page = draft.pages.find(page => page.slug === row.slug);
        const result = await tx.servicePage.updateMany({
          where: { slug: row.slug, updatedAt: row.updatedAt },
          data: enabled ? { draftContent: page!, publishedContent: page! } : { publishedContent: Prisma.DbNull },
        });
        if (result.count !== 1) throw new PublicationError('A service page changed while publishing. Reload and try again.');
      }
      return { ok: true as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
    if (!outcome.ok) return outcome;
  } catch (error) {
    return { ok: false, error: error instanceof PublicationError ? error.message
      : 'Could not confirm service publication. Reload to check the saved state before trying again.' };
  }
  // Commit the entire collection before requesting the build. A hook timeout
  // may still have started a build, so never roll approved content back here.
  let build: SiteBuildResult;
  try {
    build = await requestSiteBuild();
  } catch {
    build = { ok: false, status: 502, error: 'Check the deployment dashboard before retrying.' };
  }
  revalidatePath('/services');
  revalidatePath('/services/[slug]', 'page');
  const change = enabled ? 'Service pages approved together.' : 'Service pages removed from the next build; all drafts are kept.';
  return {
    ok: true, published: enabled, buildStarted: build.ok,
    message: build.ok
      ? `${change} Deployment started. The pages and Services navigation update together when the build finishes.${build.warning ? ` ${build.warning}` : ''}`
      : `${change} Deployment could not be confirmed: ${build.error} The live website changes only after a successful build.`,
  };
}
