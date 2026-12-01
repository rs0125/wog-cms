import { z } from 'zod';
import { editorialFields, nonEmpty, optionalProse, slug } from './editorial-schema';

// The content shape is shared with city and state pages — see
// ./editorial-schema.ts — because one wireframe renders all three. This module
// adds only what addresses a micromarket page, and re-exports the shared names
// its existing importers use.
export {
  statOverridesSchema,
  NO_OVERRIDES,
  hasAnyOverride,
  pruneOverrides,
  PROSE_BANDS,
  countWords,
} from './editorial-schema';
export type {
  EditorialImage as MicromarketImage,
  EditorialFaq as MicromarketFaq,
  StatOverrides,
} from './editorial-schema';

/**
 * One row of the Access and Connectivity table. Every cell is text as written:
 * `distance` reads "under 1 km" or "about 8 km", never a parsed number. Rows
 * render in the order given.
 */
export const accessRowSchema = z
  .object({ point: nonEmpty, nearest: nonEmpty, distance: nonEmpty, why: nonEmpty })
  .strict();

export const ACCESS_ROW_LIMIT = 20;

/**
 * Micromarket-only section between Market and Pricing. The heading falls back to
 * "Access and Connectivity in {place}" on the site; the caption names where the
 * distances come from. No rows is stored as SQL NULL, like an absent image.
 */
export const accessFields = {
  accessHeading: optionalProse.default(null),
  accessProse: optionalProse.default(null),
  accessRows: z.array(accessRowSchema).max(ACCESS_ROW_LIMIT).nullable().default(null),
  accessCaption: optionalProse.default(null),
};

export type AccessRow = z.infer<typeof accessRowSchema>;

/**
 * Editor input before validation: cells trimmed, and a row left completely
 * blank dropped, so an unused "+ Row" never blocks a save while a half-filled
 * row still fails with the cell named. No rows at all is null. Anything that
 * isn't a list passes through for the schema to reject.
 */
export function cleanAccessRows(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const rows = value
    .map((row) =>
      row && typeof row === 'object' && !Array.isArray(row)
        ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
        : row,
    )
    .filter((row) => !(row && typeof row === 'object' && Object.values(row).every((v) => v === '')));
  return rows.length ? rows : null;
}

/**
 * A micromarket is addressed by the pair, not the slug: the same locality tag
 * can exist under two cities, and only the parent city's URL resolves. Both
 * segments have to match the URL the site already builds, because the pair is
 * the join key — content whose slugs don't match a real page never renders, and
 * nothing anywhere reports it.
 */
export const micromarketSchema = z.object({
  citySlug: slug,
  slug,
  ...editorialFields,
  ...accessFields,
});

export type MicromarketInput = z.infer<typeof micromarketSchema>;
