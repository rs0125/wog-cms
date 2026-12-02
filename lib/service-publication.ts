import { createHash } from 'node:crypto';
import { SERVICE_PAGES, SERVICE_SLUGS, servicePublishSchema, type ServiceContent, type ServiceSlug } from './service-schema';

export type ServicePublicationRow = {
  slug: string;
  draftContent: unknown;
  publishedContent: unknown;
  updatedAt: Date;
};
export type ServicePublicationIssue = { slug: ServiceSlug; label: string; message: string };
export type ServicePublicationResult =
  | { ok: true; published: boolean; buildStarted: boolean; message: string }
  | { ok: false; error: string; issues?: ServicePublicationIssue[] };

/** Bind the control to the revisions the editor actually reviewed. */
export function servicePublicationVersion(rows: ServicePublicationRow[]) {
  return createHash('sha256').update(JSON.stringify(SERVICE_SLUGS.map(slug => {
    const row = rows.find(row => row.slug === slug);
    return [slug, row?.updatedAt.toISOString() ?? null];
  }))).digest('hex');
}

/** Blank optional fields do not gate publication; supplied values use blog validation. */
export function inspectServicePublication(rows: ServicePublicationRow[], source: 'draftContent' | 'publishedContent' = 'draftContent') {
  const pages: ServiceContent[] = [];
  const issues: ServicePublicationIssue[] = [];
  for (const slug of SERVICE_SLUGS) {
    const row = rows.find(row => row.slug === slug);
    const parsed = servicePublishSchema.safeParse(row?.[source]);
    if (parsed.success && parsed.data.slug === slug) pages.push(parsed.data);
    else issues.push({
      slug, label: SERVICE_PAGES[slug],
      message: !row || row[source] == null ? 'Write and save this page first.'
        : parsed.success ? 'The content does not match this page’s URL.'
          : parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; '),
    });
  }
  return { pages, issues, ready: pages.length, complete: issues.length === 0 };
}
