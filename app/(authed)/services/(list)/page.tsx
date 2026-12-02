import Link from '@/components/CmsLink';
import { getServiceSummaries } from '@/lib/content-summaries';
import { SERVICE_PAGES, SERVICE_GROUPS, SERVICE_SLUGS } from '@/lib/service-schema';
import { inspectServicePublication, servicePublicationVersion } from '@/lib/service-publication';
import { prisma } from '@/lib/prisma';
import ServicePublicationToggle from '@/components/ServicePublicationToggle';
import { isDeployConfigured } from '@/lib/deploy';

export default async function ServicePages() {
  const [rows, content] = await Promise.all([
    getServiceSummaries(),
    prisma.servicePage.findMany({ where: { slug: { in: SERVICE_SLUGS } }, select: { slug: true, draftContent: true, publishedContent: true, updatedAt: true } }),
  ]);
  const draft = inspectServicePublication(content);
  const approved = inspectServicePublication(content, 'publishedContent');
  return <main className="mx-auto max-w-4xl p-6 sm:p-10">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h1 className="cms-title">Services</h1>
    </div>
    <p className="mb-6 text-sm text-wareongo-slate">Write and save your pages as drafts using the blog format. When all required content is ready, turn on Publish Service Pages to publish them and the navigation together.</p>
    <ServicePublicationToggle publishedCount={content.filter(row => row.publishedContent !== null).length}
      navigationReady={approved.complete} ready={draft.ready} total={SERVICE_SLUGS.length}
      expectedVersion={servicePublicationVersion(content)} configured={isDeployConfigured()}
      hasDraftChanges={rows.some(row => row.hasDraft)} pendingDeployment={rows.some(row => row.staged)} />
    {SERVICE_GROUPS.map(group => <section key={group.key} aria-labelledby={group.key} className="mb-10">
    <h2 id={group.key} className="ui-panel-title mb-4">{group.label}</h2>
    <div className="space-y-4">
      {group.slugs.map(slug => {
        const name = SERVICE_PAGES[slug];
        const row = rows.find(r => r.slug === slug);
        const state = row ?? null;
        return <div key={slug} className="cms-card">
          <h3 className="ui-card-title text-ui-ink"><Link href={`/services/${slug}`} className="hover:underline">{name}</Link></h3>
          <p className="mt-1 text-sm text-wareongo-slate">/services/{slug}</p>
          <p className="mt-3 text-sm">
            {!state ? 'Not written' : state.staged
              ? state.published ? 'Ready for next build' : 'Removal ready for next build'
              : state.published ? 'Included in last build request' : 'Draft · Not on the website'}
            {state?.published && state.hasDraft && <span className="ml-3 text-wareongo-sienna">Draft changes</span>}
          </p>
          <p className="mt-2 text-sm">{draft.pages.some(page => page.slug === slug) ? 'Ready to publish' : 'Required content incomplete'}</p>
          <Link href={`/services/${slug}`} className="cms-btn mt-4">{row ? 'Edit page' : 'Write page'}</Link>
        </div>;
      })}
    </div>
    </section>)}
  </main>;
}
