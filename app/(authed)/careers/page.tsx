import { prisma } from '@/lib/prisma';
import { careersContentSchema } from '@/lib/careers-schema';
import { sameContent } from '@/lib/staging';
import { isDeployConfigured } from '@/lib/deploy';
import CareersForm from '@/components/CareersForm';
import sample from '@/content/careers.json';
import { saveCareers } from './actions';
import Link from '@/components/CmsLink';

export default async function CareersPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const row = await prisma.careersPage.findUnique({ where: { slug: 'careers' } });
  const parsed = careersContentSchema.safeParse(row ? row.draftContent : sample);
  if (!parsed.success) return <main className="mx-auto max-w-5xl p-6 sm:p-10">
    <h1 className="cms-title">Careers</h1><p className="mt-4">The saved careers content could not be read. Check its stored fields before editing.</p>
  </main>;
  const { saved } = await searchParams;
  return <main className="mx-auto max-w-5xl p-6 sm:p-10">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="cms-title mb-2">Careers</h1>
        <a href="https://wareongo.com/careers" target="_blank" rel="noreferrer" className="text-sm hover:underline">wareongo.com/careers ↗</a>
      </div>
      <Link href="/careers/applications" className="cms-btn">View applications</Link>
    </div>
    {!row && <p className="cms-card mt-5 text-sm">Review the initial role details and application links, then save them for the next build.</p>}
    {saved && <p role="status" className="cms-card mt-5 text-sm">{saved === 'publish'
      ? 'Saved for the next build. Deploy now or wait for the nightly build.' : 'Draft saved. The approved website content is unchanged.'}</p>}
    <CareersForm key={row?.updatedAt.toISOString() ?? 'new'} content={parsed.data}
      expectedUpdatedAt={row?.updatedAt.toISOString() ?? 'new'} action={saveCareers} deployable={isDeployConfigured()}
      state={{ hasDraft: !row || !sameContent(row.draftContent, row.publishedContent), staged: !!row && !sameContent(row.publishedContent, row.deployedContent) }} />
  </main>;
}
