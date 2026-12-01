import { z } from 'zod';

const slug = '[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?';
const pathsByKind = {
  STATE: new RegExp(`^/listings/state/${slug}$`),
  CITY: new RegExp(`^/listings/city/${slug}$`),
  MICROMARKET: new RegExp(`^/listings/city/${slug}/${slug}$`),
};

export const listingHubSchema = z.object({
  path: z.string(),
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
}).refine(hub => pathsByKind[hub.kind].test(hub.path), { message: 'Page kind must match its existing URL.', path: ['path'] });

export type ListingHubCopy = z.infer<typeof listingHubSchema>;
