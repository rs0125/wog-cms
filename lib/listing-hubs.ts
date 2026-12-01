import { z } from 'zod';

export const listingHubSchema = z.object({
  path: z.string().regex(/^\/listings\/(city|state)\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/),
  kind: z.enum(['STATE', 'CITY', 'MICROMARKET']),
  name: z.string().trim().min(1),
  seoTitle: z.string().trim().min(1).max(60),
  h1: z.string().trim().min(1),
  metaDescription: z.string().trim().min(1),
  contentLine: z.string().trim(),
  faqQuestion: z.string().trim(),
  faqAnswer: z.string().trim(),
  alternateNames: z.array(z.string().trim().min(1)),
  status: z.enum(['DRAFT', 'PUBLISHED']),
}).refine(hub => Boolean(hub.faqQuestion) === Boolean(hub.faqAnswer), {
  message: 'Provide both the FAQ question and answer, or leave both empty.', path: ['faqQuestion'],
}).refine(hub => hub.kind === 'STATE' ? /^\/listings\/state\/[^/]+$/.test(hub.path)
  : hub.kind === 'CITY' ? /^\/listings\/city\/[^/]+$/.test(hub.path)
  : /^\/listings\/city\/[^/]+\/[^/]+$/.test(hub.path), { message: 'Page kind must match its existing URL.', path: ['path'] });

export type ListingHubCopy = z.infer<typeof listingHubSchema>;
export const listingHubContentOf = (hub: ListingHubCopy) => listingHubSchema.parse(hub);
