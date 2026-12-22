import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loader } from './helpers/agent-cms.mjs';
import { harness, form } from './helpers/micromarket-ad.mjs';

const { parseAdCopyImport, adCopyChanges, adCopyChangeKey, applyAdCopyChanges, undoAdCopyChanges } = loader()('lib/micromarket-ad-import.ts');
const seeds = fs.readdirSync(new URL('../content/micromarket-ad-pages/', import.meta.url)).map(file => JSON.parse(fs.readFileSync(new URL('../content/micromarket-ad-pages/' + file, import.meta.url), 'utf8')));
const peenya = seeds.find(page => page.slug === 'peenya');
for (const original of seeds) test(`${original.slug}: download-shaped JSON imports local fields and retains identity and layout`, () => {
  const candidate = structuredClone(original);
  candidate.copy.heroHeading = 'Imported warehouse heading';
  candidate.copy.introText = 'Imported introduction with {listings} spaces.';
  candidate.area.whereItIs = 'Imported area guide.';
  candidate.rentGuide.intro = 'Rates from {rentRange}.';
  if (candidate.rentGuide.sections) candidate.rentGuide.sections[0].body = 'Imported titled section.';
  candidate.mapBylines[0].byline = 'Imported byline';
  candidate.faqs = [{ q: 'Imported question?', a: 'Imported answer.' }];
  const parsed = parseAdCopyImport('\uFEFF' + JSON.stringify(candidate), original);
  const selected = adCopyChanges(original, parsed).map(adCopyChangeKey);
  assert.deepEqual(applyAdCopyChanges(original, parsed, []).content, original);
  const result = applyAdCopyChanges(original, parsed, selected);
  assert.deepEqual(result.content, candidate);
  assert.deepEqual(undoAdCopyChanges(result.content, result.changes), original);
  result.content.copy.heroHeading = 'Later manual heading';
  const undone = undoAdCopyChanges(result.content, result.changes);
  assert.equal(undone.copy.heroHeading, 'Later manual heading');
  assert.deepEqual(undone.faqs, original.faqs);
});

test('rejects malformed, oversized and unsafe input, unknown fields, wrong page and changed layout', () => {
  for (const raw of ['{', 'null', '[]', ' '.repeat(64001), JSON.stringify({ ...peenya, extra: 'unknown' })]) assert.throws(() => parseAdCopyImport(raw, peenya));
  for (const mutate of [
    p => { p.citySlug = 'hosur'; p.slug = 'hosur'; }, p => { p.slug = 'hoskote'; }, p => { p.name = 'Wrong name'; },
    p => { p.version = 2; }, p => { p.copy.heroHeading = '<b>HTML</b>'; }, p => { p.copy.introText = '{unknown}'; },
    p => { p.copy.heroHeading = 'x'.repeat(121); }, p => { p.copy.introText = '🙂'.repeat(2001); },
    p => { p.mapBylines.reverse(); }, p => { p.mapBylines[0].slug = 'new-marker'; }, p => { p.mapBylines.push(p.mapBylines[0]); },
    p => { delete p.area.whoItSuits; }, p => { p.rentGuide.sections = [{ title: 'New', body: 'Shape' }]; },
    p => { p.copy.callback = 'Unknown field'; }, p => { p.faqs = []; }, p => { p.faqs[0].a = 123; },
  ]) { const page = structuredClone(peenya); mutate(page); assert.throws(() => parseAdCopyImport(JSON.stringify(page), peenya)); }
});

test('stale selections cannot replace copy edited since review; omitted intro is preserved', () => {
  const candidate = structuredClone(peenya); candidate.copy.heroHeading = 'Imported heading';
  const selected = adCopyChanges(peenya, candidate).map(adCopyChangeKey);
  const current = structuredClone(peenya); current.copy.heroHeading = 'New manual heading'; current.copy.introText = 'Keep this introduction.';
  assert.deepEqual(applyAdCopyChanges(current, candidate, selected).content, current);
  candidate.copy.introText = '';
  const changes = adCopyChanges(current, candidate).filter(c => c.path === 'copy.introText').map(adCopyChangeKey);
  assert.equal(applyAdCopyChanges(current, candidate, changes).content.copy.introText, '');
  assert.throws(() => applyAdCopyChanges(current, { ...candidate, slug: 'hoskote' }, selected), /different page/);
});

test('imported copy passes real draft/publish actions; incomplete draft and stale revisions stay protected', async () => {
  const candidate = structuredClone(peenya); candidate.copy.introText = 'Imported intro'; candidate.faqs[0].a = 'Imported answer.';
  const imported = applyAdCopyChanges(peenya, candidate, adCopyChanges(peenya, candidate).map(adCopyChangeKey)).content;
  for (const intent of ['draft', 'publish']) {
    const h = harness();
    await assert.rejects(h.save(undefined, form({ intent }, imported)), error => error.location?.endsWith('saved=' + intent));
    assert.deepEqual(h.writes[0].data.draftContent, imported);
    assert.deepEqual(h.writes[0].data.publishedContent, intent === 'draft' ? undefined : imported);
  }
  const blank = structuredClone(candidate); blank.faqs[0].a = '';
  const draft = parseAdCopyImport(JSON.stringify(blank), peenya);
  const h = harness();
  assert.equal((await h.save(undefined, form({ intent: 'publish' }, draft))).ok, false);
  assert.equal(h.writes.length, 0);
  assert.match((await harness({ count: 0 }).save(undefined, form({}, imported))).error, /changed after/);
});
