import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const sample = JSON.parse(fs.readFileSync(path.join(root, 'content/careers.json')));
const revision = '2026-11-04T00:00:00.000Z';

function harness({ denied = false, count = 1, failure, duplicate = false } = {}) {
  const writes = [];
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const exports = {};
    const compiled = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const write = async query => { writes.push(query); if (failure) throw new Error('private detail'); if (duplicate) throw { code: 'P2002' }; return { count }; };
    vm.runInNewContext(compiled, { exports, module: { exports }, Date, URL, Object, Error, console: { error() {} }, require(id) {
      if (id === 'zod') return require('zod');
      if (id === 'next/navigation') return { redirect: location => { throw Object.assign(new Error('redirect'), { location }); } };
      if (id === '@/lib/auth') return { requireUser: async () => { if (denied) throw new Error('unauthenticated'); } };
      if (id === '@/lib/prisma') return { prisma: { careersPage: { create: write, updateMany: write } } };
      if (id.startsWith('@/')) return load(`${id.slice(2)}.ts`);
      throw new Error(`Unexpected import: ${id}`);
    } }, { filename: file });
    modules.set(file, exports); return exports;
  }
  return { writes, save: load('app/(authed)/careers/actions.ts').saveCareers };
}
function form(content = sample, extra = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ content: JSON.stringify(content), expectedUpdatedAt: revision, intent: 'draft', ...extra })) data.set(key, value);
  return data;
}
test('direct action calls require authentication', async () => {
  const h = harness({ denied: true });
  await assert.rejects(h.save(undefined, form()), /unauthenticated/); assert.equal(h.writes.length, 0);
});
test('role details and chips can be saved as a private draft with an atomic revision check', async () => {
  const h = harness(); await assert.rejects(h.save(undefined, form()), e => e.location === '/careers?saved=draft');
  assert.equal(h.writes[0].where.updatedAt.toISOString(), revision);
  assert.equal(h.writes[0].data.publishedContent, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(h.writes[0].data.draftContent.roles)), sample.roles);
});
test('publishing validates destinations before writing an approved revision', async () => {
  const h = harness();
  const unfinished = structuredClone(sample); unfinished.roles[0].applyUrl = '';
  assert.equal((await h.save(undefined, form(unfinished, { intent: 'publish' }))).ok, false);
  assert.equal(h.writes.length, 0);
  await assert.rejects(h.save(undefined, form(sample, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
  assert.equal(JSON.stringify(h.writes[0].data.draftContent), JSON.stringify(h.writes[0].data.publishedContent));
});

test('older CMS roles without optional chip fields still save', async () => {
  const h = harness(); const legacy = structuredClone(sample);
  delete legacy.roles[0].duration; delete legacy.roles[0].compensation;
  await assert.rejects(h.save(undefined, form(legacy)), e => e.location.endsWith('saved=draft'));
  assert.equal(h.writes[0].data.draftContent.roles[0].duration, '');
  assert.equal(h.writes[0].data.draftContent.roles[0].compensation, '');
});
test('widget copy saves through the approved contract and older pages receive editable defaults', async () => {
  const legacy = structuredClone(sample);
  const keys = ['interestTitle', 'interestDescription', 'interestSubmitLabel', 'interestSuccessMessage'];
  keys.forEach(key => { delete legacy[key]; });
  const h = harness();
  await assert.rejects(h.save(undefined, form(legacy, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
  for (const key of keys) assert.equal(h.writes[0].data.publishedContent[key], sample[key]);
  const edited = { ...sample, interestTitle: 'Share your interests', interestSubmitLabel: 'Send introduction' };
  const roundtrip = harness();
  await assert.rejects(roundtrip.save(undefined, form(edited, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
  assert.equal(roundtrip.writes[0].data.publishedContent.interestTitle, edited.interestTitle);
  assert.equal(roundtrip.writes[0].data.publishedContent.interestSubmitLabel, edited.interestSubmitLabel);
  const invalid = harness();
  const result = await invalid.save(undefined, form({ ...sample, interestSuccessMessage: ' ' }, { intent: 'publish' }));
  assert.ok(result.fieldErrors.interestSuccessMessage); assert.equal(invalid.writes.length, 0);
});
test('unfinished roles can be drafted but cannot be approved while open', async () => {
  const content = structuredClone(sample);
  content.roles[0].title = '';
  content.roles[0].location = '';
  const h = harness();
  await assert.rejects(h.save(undefined, form(content)), e => e.location.endsWith('saved=draft'));
  const publish = harness();
  const result = await publish.save(undefined, form(content, { intent: 'publish' }));
  assert.equal(result.ok, false);
  assert.ok(result.fieldErrors['roles.0.title']);
  assert.ok(result.fieldErrors['roles.0.location']);
  assert.equal(publish.writes.length, 0);
  content.roles[0].isOpen = false;
  await assert.rejects(publish.save(undefined, form(content, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
});
test('optional chips clear, trimmed fallback emails save, and incomplete page copy stays private', async () => {
  const content = structuredClone(sample);
  content.roles[0].duration = '   ';
  content.roles[0].compensation = '';
  content.roles[0].applyUrl = '';
  content.applicationEmail = '  hiring@example.com  ';
  const h = harness();
  await assert.rejects(h.save(undefined, form(content, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
  assert.equal(h.writes[0].data.publishedContent.roles[0].duration, '');
  assert.equal(h.writes[0].data.publishedContent.roles[0].compensation, '');
  assert.equal(h.writes[0].data.publishedContent.applicationEmail, 'hiring@example.com');
  const invalid = harness(); content.title = ' ';
  const result = await invalid.save(undefined, form(content, { intent: 'publish' }));
  assert.ok(result.fieldErrors.title);
  assert.equal(invalid.writes.length, 0);
});
test('an approved empty roles list intentionally closes all openings', async () => {
  const h = harness();
  await assert.rejects(h.save(undefined, form({ ...sample, roles: [] }, { intent: 'publish' })), e => e.location.endsWith('saved=publish'));
  assert.equal(h.writes[0].data.publishedContent.roles.length, 0);
});
test('first save creates a private draft and concurrent creates do not overwrite it', async () => {
  const h = harness(); await assert.rejects(h.save(undefined, form(sample, { expectedUpdatedAt: 'new' })), e => e.location.endsWith('saved=draft'));
  assert.equal(h.writes[0].data.slug, 'careers'); assert.equal(h.writes[0].data.publishedContent, undefined);
  const duplicate = harness({ duplicate: true });
  assert.match((await duplicate.save(undefined, form(sample, { expectedUpdatedAt: 'new' }))).error, /another tab/);
});
test('stale edits and database failures preserve the editor with a useful error', async () => {
  assert.match((await harness({ count: 0 }).save(undefined, form())).error, /changed after you opened/);
  const result = await harness({ failure: true }).save(undefined, form());
  assert.match(result.error, /edits are still here/); assert.doesNotMatch(result.error, /private detail/);
});
test('invalid content, unsafe links, duplicate IDs and unknown intents cannot save', async () => {
  const badUrl = structuredClone(sample); badUrl.roles[0].applyUrl = 'javascript:alert(1)';
  const duplicate = structuredClone(sample); duplicate.roles.push({ ...duplicate.roles[0] });
  const badChip = structuredClone(sample); badChip.roles[0].duration = { text: '3 months' };
  for (const input of [form(badUrl), form(duplicate), form(badChip), form(sample, { intent: 'delete' }), form(sample, { content: '{' }), form(sample, { expectedUpdatedAt: '' })]) {
    const h = harness(); assert.equal((await h.save(undefined, input)).ok, false); assert.equal(h.writes.length, 0);
  }
});
