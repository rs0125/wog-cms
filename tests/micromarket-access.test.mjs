import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { disconnected, schemas, fixtures, memory, csv, row, editorial } from './helpers/agent-cms.mjs';

const { Prisma } = createRequire(import.meta.url)('@prisma/client');
const repository = disconnected('lib/agent-cms/repository.ts');
const staging = disconnected('lib/micromarket-staging.ts');
const { micromarketSchema, cleanAccessRows } = disconnected('lib/micromarket-schema.ts');
const code = (name) => (error) => error.code === name;

const ACCESS = ['accessHeading', 'accessProse', 'accessRows', 'accessCaption'];
// Exactly the header of the 1 Dec part 2 and part 3 import files.
const SHIPPED_HEADER = 'city_slug,slug,name,seoTitle,metaDescription,h1,heroEyebrow,heroProse,heroImage,marketHeading,marketProse,marketImage,rentsHeading,rentsProse,specHeading,specProse,inventoryHeading,faqs,relatedBlogs,accessHeading,accessProse,accessRows,accessCaption';
const rows = [
  { point: 'National highway', nearest: 'NH-48 (Tumkur Road)', distance: 'about 2.5 km', why: 'Line-haul freight' },
  { point: 'Ring road / expressway', nearest: 'Outer Ring Road', distance: 'under 1 km', why: 'Cross-city distribution' },
];
const target = fixtures.micromarket.target;
const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
const accessCsv = (accessRows) => `city_slug,slug,accessRows\r\n${target.city_slug},${target.slug},${accessRows}`;

test('micromarket CSV columns end with the access section and accept the shipped header exactly', () => {
  const columns = (type) => schemas.schemaFor(type).columns;
  assert.deepEqual(columns('micromarket').slice(-4), ACCESS);
  // Every shipped column is known (the files leave statOverrides out, which preserves it).
  assert.deepEqual(SHIPPED_HEADER.split(',').filter((c) => !columns('micromarket').includes(c)), []);
  for (const type of ['city', 'state']) assert.equal(columns(type).some((c) => c.startsWith('access')), false, type);
  const [item] = schemas.csvRows('micromarket', `${SHIPPED_HEADER}\r\n${[
    target.city_slug, target.slug, 'Test place', 'Title', '{listings} listings', 'Heading', 'null', 'Lead.', 'null',
    '', '', '', '', '', '', '', '', '[]', '[]', 'Access and Connectivity in Test', 'Access **prose**.',
    cell(JSON.stringify(rows)), 'Straight-line distance. Map data © OpenStreetMap contributors.',
  ].join(',')}`);
  assert.deepEqual(item.patch.accessRows, rows);
  assert.equal(item.patch.accessHeading, 'Access and Connectivity in Test');
  assert.equal(item.patch.accessProse, 'Access **prose**.');
  assert.equal(Object.hasOwn(item.patch, 'marketProse'), false, 'empty cells preserve');
  const parsed = schemas.parseContent(target, { ...editorial, ...item.patch });
  assert.deepEqual(parsed.accessRows, rows);
});

test('access cells: empty preserves, [] and null clear, unknown or blank row keys are rejected', () => {
  assert.equal(Object.hasOwn(schemas.csvRows('micromarket', `city_slug,slug,name,accessRows\r\n${target.city_slug},${target.slug},Renamed,`)[0].patch, 'accessRows'), false);
  assert.deepEqual(schemas.csvRows('micromarket', accessCsv('[]'))[0].patch.accessRows, []);
  assert.equal(schemas.csvRows('micromarket', accessCsv('null'))[0].patch.accessRows, null);
  assert.equal(schemas.csvRows('micromarket', `city_slug,slug,accessCaption\r\n${target.city_slug},${target.slug},null`)[0].patch.accessCaption, null);
  assert.throws(() => schemas.parseContent(target, { ...editorial, accessRows: [{ ...rows[0], km: 2 }] }), /km/);
  assert.throws(() => schemas.parseContent(target, { ...editorial, accessRows: [{ ...rows[0], why: ' ' }] }));
  assert.throws(() => schemas.parseContent(target, { ...editorial, accessRows: Array(21).fill(rows[0]) }));
  for (const type of ['city', 'state']) {
    assert.throws(() => schemas.parseContent(fixtures[type].target, { ...editorial, accessProse: 'Copy.' }), /accessProse/);
    assert.throws(() => schemas.csvRows(type, `slug,accessProse\r\ntest-${type},Copy.`), code('CSV_HEADERS'));
  }
});

test('imports preserve existing access content on empty cells and clear it with []', async () => {
  const h = memory();
  const existing = {
    ...editorial, ...target, citySlug: target.city_slug, status: 'DRAFT', deployedContent: null,
    accessHeading: 'Access', accessProse: 'Kept prose.', accessRows: rows, accessCaption: 'Source.',
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  };
  delete existing.city_slug; delete existing.page_type;
  h.state().native.set(schemas.pageRef(target), existing);
  const kept = await h.prepare('micromarket', [{ ...row(target, {}), name: 'Renamed', accessRows: undefined }]);
  assert.deepEqual(kept.changes[0].after.accessRows, rows);
  assert.ok(kept.changes[0].diff.some((d) => d.field === 'name'));
  assert.equal(kept.changes[0].diff.some((d) => d.field.startsWith('access')), false);
  const h2 = memory();
  h2.state().native.set(schemas.pageRef(target), existing);
  const cleared = await h2.prepare('micromarket', [{ ...row(target, {}), accessRows: [] }]);
  assert.deepEqual(cleared.changes[0].diff.find((d) => d.field === 'accessRows'), { field: 'accessRows', before: rows, after: [] });
  assert.equal(cleared.changes[0].after.accessProse, 'Kept prose.');
});

test('approval writes no access rows as SQL NULL and keeps set rows in order', async () => {
  for (const [accessRows, expected] of [[[], Prisma.DbNull], [null, Prisma.DbNull], [rows, rows]]) {
    const writes = [];
    const db = { micromarketPage: { create: async ({ data }) => writes.push(data) } };
    await new repository.CmsRepository(db).approveNative(target, schemas.parseContent(target, { ...editorial, accessRows }, true), null);
    assert.equal(writes.length, 1);
    if (expected === Prisma.DbNull) assert.equal(writes[0].accessRows, Prisma.DbNull);
    else assert.deepEqual(writes[0].accessRows, expected);
    assert.equal(writes[0].status, 'PUBLISHED');
  }
  // City pages gain no access columns on approval.
  const writes = [];
  const db = { locationPage: { create: async ({ data }) => writes.push(data) } };
  await new repository.CmsRepository(db).approveNative(fixtures.city.target, schemas.parseContent(fixtures.city.target, editorial, true), null);
  assert.equal(ACCESS.some((key) => Object.hasOwn(writes[0], key)), false);
});

test('snapshots omit unset access fields, so pages deployed before the section stay Published', () => {
  const page = { ...editorial, citySlug: 'test-city', slug: 'test-market', status: 'PUBLISHED',
    accessHeading: null, accessProse: null, accessRows: null, accessCaption: null };
  const snapshot = staging.contentOf(page);
  assert.equal(ACCESS.some((key) => Object.hasOwn(snapshot, key)), false);
  assert.equal(staging.stateOf({ ...page, deployedContent: snapshot }), 'PUBLISHED');
  const legacy = { ...snapshot };
  assert.equal(staging.stateOf({ ...page, deployedContent: legacy }), 'PUBLISHED');
  const filled = { ...page, accessProse: 'New access copy.', accessRows: rows };
  assert.deepEqual(staging.contentOf(filled).accessRows, rows);
  assert.equal(staging.contentOf(filled).accessProse, 'New access copy.');
  assert.equal(staging.stateOf({ ...filled, deployedContent: legacy }), 'STAGED');
  assert.equal(staging.stateOf({ ...filled, deployedContent: staging.contentOf(filled) }), 'PUBLISHED');
  // Native import reads expose set access fields and omit unset ones.
  const read = repository.nativeContent('micromarket', filled);
  assert.deepEqual(read.accessRows, rows);
  assert.equal(Object.hasOwn(repository.nativeContent('micromarket', page), 'accessRows'), false);
});

test('editor input: trimmed cells, blank rows dropped, half-filled rows rejected', () => {
  const base = { ...editorial, citySlug: 'test-city', slug: 'test-market', status: 'DRAFT' };
  assert.equal(cleanAccessRows(null), null);
  assert.equal(cleanAccessRows([{ point: ' ', nearest: '', distance: '', why: '' }]), null);
  assert.deepEqual(cleanAccessRows([{ point: ' A ', nearest: 'B', distance: '1 km', why: 'C' }, { point: '', nearest: '', distance: '', why: '' }]),
    [{ point: 'A', nearest: 'B', distance: '1 km', why: 'C' }]);
  assert.equal(micromarketSchema.parse({ ...base }).accessRows, null, 'absent fields default to null');
  const half = micromarketSchema.safeParse({ ...base, accessRows: cleanAccessRows([{ point: 'A', nearest: '', distance: '', why: '' }]) });
  assert.equal(half.success, false);
  assert.deepEqual(half.error.issues[0].path, ['accessRows', 0, 'nearest']);
});
