import { z } from 'zod';
import { blogSchema, blogBlockSchema, tableRowsMatchHeaders } from './blog-schema';
import { SERVICE_PAGES, SERVICE_SLUGS, type ServiceSlug } from './service-catalog';

export { SERVICE_PAGES, SERVICE_SLUGS, SERVICE_GROUPS, type ServiceSlug } from './service-catalog';
export const isServiceSlug = (slug: string): slug is ServiceSlug => Object.hasOwn(SERVICE_PAGES, slug);
const slugSchema = z.enum(SERVICE_SLUGS);

// Drafts may be unfinished, including a newly added empty block. Published
// revisions use the same complete block validation as blogs below.
const text = z.string().max(20000);
const draftBlockSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('h2'), text }),
  z.object({ kind: z.literal('h3'), text }),
  z.object({ kind: z.literal('p'), text }),
  z.object({ kind: z.literal('ul'), items: z.array(text).max(100) }),
  z.object({ kind: z.literal('ol'), items: z.array(text).max(100) }),
  z.object({ kind: z.literal('table'), table: z.object({ headers: z.array(text).max(50), rows: z.array(z.array(text).max(50)).max(300) }) }),
  z.object({ kind: z.literal('images'), images: z.array(z.object({
    url: z.string().url().startsWith('https://'), alt: text,
    width: z.number().int().positive(), height: z.number().int().positive(),
  })).max(4), caption: text }),
]);

export const serviceDraftSchema = z.object({
  slug: slugSchema,
  title: z.string().max(300),
  seoTitle: z.string().max(300),
  description: z.string().max(1000),
  summary: text,
  keywords: z.array(z.string().max(300)).max(100).default([]),
  blocks: z.array(draftBlockSchema).max(300),
  faqs: z.array(z.object({ q: text, a: text })).max(100).default([]),
  // Share blog editorial fields and validation. Defaults keep previously saved
  // service revisions editable; publishing still uses the service workflow.
  author: blogSchema.shape.author.default(null),
  thumbnail: blogSchema.shape.thumbnail,
  related: blogSchema.shape.related.default([]),
  datePublished: blogSchema.shape.datePublished.default(null),
  dateModified: blogSchema.shape.dateModified.nullable().default(null),
  sortOrder: blogSchema.shape.sortOrder.default(0),
});

export type ServiceContent = z.infer<typeof serviceDraftSchema>;
export const hasServiceWriting = (blocks: ServiceContent['blocks']) => blocks.some(b =>
  b.kind === 'p' ? Boolean(b.text.trim())
    : b.kind === 'ul' || b.kind === 'ol' ? b.items.some(s => s.trim())
      : b.kind === 'table' ? b.table.rows.some(row => row.some(s => s.trim())) : false,
);

const completeServiceSchema = serviceDraftSchema.extend({
  author: serviceDraftSchema.shape.author.removeDefault(),
  thumbnail: serviceDraftSchema.shape.thumbnail.removeDefault(),
  related: serviceDraftSchema.shape.related.removeDefault(),
  datePublished: serviceDraftSchema.shape.datePublished.removeDefault(),
  dateModified: serviceDraftSchema.shape.dateModified.removeDefault(),
  sortOrder: serviceDraftSchema.shape.sortOrder.removeDefault(),
  title: z.string().trim().min(1, 'Add a page heading.').max(300),
  seoTitle: z.string().trim().min(1, 'Add an SEO title.').max(300),
  description: z.string().trim().min(1, 'Add a meta description.').max(1000),
  summary: z.string().trim().min(1, 'Add an introduction.').max(20000),
  blocks: z.array(blogBlockSchema).min(1, 'Write service content before publishing.').max(300).refine(tableRowsMatchHeaders, {
    message: 'Every table row must have the same number of cells as headers.',
  }),
  faqs: blogSchema.shape.faqs,
  keywords: blogSchema.shape.keywords,
}).refine(p => hasServiceWriting(p.blocks), {
  path: ['blocks'], message: 'Write service content in a paragraph, list or table before publishing.',
});

// Publishing also saves a draft. Preserve every draft size/shape constraint so
// a published revision can always be reopened and edited by the CMS.
export const servicePublishSchema = serviceDraftSchema.pipe(completeServiceSchema);

export const emptyService = (slug: ServiceSlug): ServiceContent => ({
  slug, title: SERVICE_PAGES[slug], seoTitle: `${SERVICE_PAGES[slug]} | WareOnGo`,
  description: '', summary: '', keywords: [], blocks: [], faqs: [],
  author: null, thumbnail: null, related: [], datePublished: null,
  dateModified: new Date().toISOString().slice(0, 10), sortOrder: 0,
});
