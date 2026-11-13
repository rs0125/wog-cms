import { z } from 'zod';

const text = z.string().trim();
export function safeApplicationUrl(value: string): string | undefined {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && url.hostname && !url.username && !url.password) return url.href;
  } catch { /* Unfinished links have no clickable preview. */ }
}
const applicationUrl = z.string().trim().max(2000).refine(value => {
  if (!value) return true;
  return !!safeApplicationUrl(value);
}, 'Use a full HTTPS application URL, or leave blank to use the application email.');

export const careerRoleSchema = z.object({
  id: text.max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use a unique lowercase ID with hyphens.'),
  title: text.max(200),
  department: text.max(100),
  summary: text.max(1000),
  location: text.max(200),
  employmentType: text.max(100),
  duration: z.string().trim().max(100).optional().default(''),
  compensation: z.string().trim().max(100).optional().default(''),
  applyUrl: applicationUrl,
  isOpen: z.boolean(),
});

export const careersContentSchema = z.object({
  slug: z.literal('careers'),
  seoTitle: text.max(300),
  description: text.max(1000),
  title: text.max(300),
  intro: text.max(2000),
  cultureTitle: text.max(300),
  cultureDescription: text.max(2000),
  interestTitle: text.max(300).default('Think You Don’t Fit In?'),
  interestDescription: text.max(1000).default('The right role isn’t always listed. Tell us a little about yourself and what you’d like to work on.'),
  interestSubmitLabel: text.max(100).default('Introduce yourself'),
  interestSuccessMessage: text.max(1000).default('Thanks for introducing yourself. We’ve received your details and will get in touch if there’s a role that fits.'),
  applicationEmail: z.string().trim().pipe(z.union([z.literal(''), z.email('Enter a valid fallback email address.').max(254)])),
  roles: z.array(careerRoleSchema).max(100),
}).superRefine((page, ctx) => {
  const ids = new Set<string>();
  page.roles.forEach((role, index) => {
    if (ids.has(role.id)) ctx.addIssue({ code: 'custom', path: ['roles', index, 'id'], message: 'Each role needs a unique ID.' });
    ids.add(role.id);
  });
});

export const publishedCareersSchema = careersContentSchema.superRefine((page, ctx) => {
  for (const key of ['seoTitle', 'description', 'title', 'intro', 'cultureTitle', 'cultureDescription', 'interestTitle', 'interestDescription', 'interestSubmitLabel', 'interestSuccessMessage'] as const) {
    if (!page[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'Complete this field before saving for the next build.' });
  }
  page.roles.forEach((role, index) => {
    if (!role.isOpen) return;
    for (const key of ['title', 'department', 'summary', 'location', 'employmentType'] as const) {
      if (!role[key]) ctx.addIssue({ code: 'custom', path: ['roles', index, key], message: 'Complete this field before opening the role.' });
    }
    if (role.isOpen && !role.applyUrl && !page.applicationEmail) ctx.addIssue({ code: 'custom', path: ['roles', index, 'applyUrl'],
      message: 'Add an application URL or the shared application email before approving an open role.' });
  });
});

export type CareersContent = z.infer<typeof careersContentSchema>;
export type CareerRole = z.infer<typeof careerRoleSchema>;

export type CareersSaveResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function careersFieldErrors(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}
