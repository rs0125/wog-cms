import { MAX_MICROMARKET_AD_BYTES, MICROMARKET_AD_COPY_FIELDS } from './micromarket-ad-content.mjs';
import { readMicromarketAdPage, type MicromarketAdContent } from './micromarket-ad-schema';

export type AdCopyChange = { path: string; label: string; before: unknown; after: unknown };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const adCopyChangeKey = (change: AdCopyChange) => JSON.stringify(change);

export function parseAdCopyImport(raw: string, current: MicromarketAdContent): MicromarketAdContent {
  if (new TextEncoder().encode(raw).length > MAX_MICROMARKET_AD_BYTES) throw new Error('Choose one page under 64 KB.');
  let value: unknown;
  try { value = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Could not read this JSON. Check its syntax and try again.'); }
  const page = readMicromarketAdPage(value, true);
  if (page.citySlug !== current.citySlug || page.slug !== current.slug || page.name !== current.name) {
    throw new Error('This JSON belongs to a different page. Use the template downloaded from this editor.');
  }
  if (!same(page.mapBylines.map(item => item.slug), current.mapBylines.map(item => item.slug))) {
    throw new Error('Map locations and their order come from this page’s template. Edit only the bylines.');
  }
  const shape = (p: MicromarketAdContent) => ['whoItSuits' in p.area, 'description' in p.rentGuide, 'sections' in p.rentGuide];
  if (!same(shape(page), shape(current))) throw new Error('Keep this page’s area cards and rent-guide structure. Use its own template.');
  return page;
}

export function adCopyChanges(current: MicromarketAdContent, imported: MicromarketAdContent): AdCopyChange[] {
  const changes: AdCopyChange[] = [];
  const add = (path: string, label: string, before: unknown, after: unknown) => {
    // An omitted optional intro preserves existing copy; an explicit empty string can clear it.
    if (after !== undefined && !same(before, after)) changes.push({ path, label, before, after });
  };
  for (const field of MICROMARKET_AD_COPY_FIELDS) {
    const key = field.key as keyof MicromarketAdContent['copy'];
    add('copy.' + key, field.label, current.copy[key], imported.copy[key]);
  }
  for (const key of ['whereItIs', 'whoItSuits'] as const) add('area.' + key, key === 'whereItIs' ? 'Area guide' : 'Who it suits', current.area[key], imported.area[key]);
  for (const key of ['intro', 'description', 'sections'] as const) add('rentGuide.' + key, 'Rent guide ' + key, current.rentGuide[key], imported.rentGuide[key]);
  current.mapBylines.forEach((item, i) => add(`mapBylines.${i}.byline`, `Map byline: ${item.slug}`, item.byline, imported.mapBylines[i].byline));
  add('faqs', 'Local FAQs', current.faqs, imported.faqs);
  return changes;
}

function fieldAt(page: MicromarketAdContent, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], page);
}
function setField(page: MicromarketAdContent, path: string, value: unknown) {
  const keys = path.split('.'), key = keys.pop()!;
  const parent = keys.reduce<unknown>((value, part) => (value as Record<string, unknown>)[part], page) as Record<string, unknown>;
  if (value === undefined) delete parent[key];
  else parent[key] = structuredClone(value);
}
export function applyAdCopyChanges(current: MicromarketAdContent, imported: MicromarketAdContent, selected: string[]) {
  // Revalidate at apply time. Only recognized editable paths from the current comparison can be set.
  const validated = parseAdCopyImport(JSON.stringify(imported), current);
  const changes = adCopyChanges(current, validated).filter(change => selected.includes(adCopyChangeKey(change)));
  const next = structuredClone(current);
  changes.forEach(change => setField(next, change.path, change.after));
  return { content: readMicromarketAdPage(next, true), changes };
}
export function undoAdCopyChanges(current: MicromarketAdContent, changes: AdCopyChange[]) {
  const next = structuredClone(current);
  // Later manual edits survive undo.
  changes.forEach(change => { if (same(fieldAt(next, change.path), change.after)) setField(next, change.path, change.before); });
  return readMicromarketAdPage(next, true);
}
