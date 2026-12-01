import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const header = { path: '/listings/city/hyderabad/secunderabad', kind: 'MICROMARKET', name: 'Secunderabad',
  seoTitle: 'Warehouses for Rent in Secunderabad', h1: 'Warehouses for Rent in Secunderabad',
  metaDescription: '{listings} verified warehouses', contentLine: 'Begumpet and Marredpally sit inside this micromarket.',
  faqQuestion: '', faqAnswer: '', alternateNames: [], status: 'PUBLISHED' };

function harness({ denied = false, count = 1 } = {}) {
  const writes = [];
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name);
    const exports = {};
    cache.set(name, exports);
    const code = ts.transpileModule(fs.readFileSync(new URL(name, root), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { exports, module: { exports }, Date, Object, Set, Number, String,
      require(id) {
        if (id === 'zod') return require(id);
        if (id === '@/lib/auth') return { requireUser: async () => { if (denied) throw new Error('unauthenticated'); } };
        if (id === '@/lib/prisma') return { prisma: { listingHub: { updateMany: async value => { writes.push(value); return { count }; } } } };
        if (id === 'next/navigation') return { redirect: path => { throw Object.assign(new Error('redirect'), { path }); } };
        if (id.startsWith('@/')) return load(id.slice(2) + '.ts');
        throw new Error(`Unexpected import ${id}`);
      },
    });
    return exports;
  }
  return { writes, update: load('app/(authed)/listing-hubs/actions.ts').updateListingHub };
}

function form(extra = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...header, expectedUpdatedAt: '2026-12-02T00:00:00.000Z', ...extra })) {
    data.set(key, Array.isArray(value) ? value.join('\n') : value);
  }
  return data;
}

test('listing header saves require authentication and a current revision', async () => {
  const denied = harness({ denied: true });
  await assert.rejects(denied.update(undefined, form()), /unauthenticated/);
  assert.equal(denied.writes.length, 0);
  const h = harness();
  assert.match(await h.update(undefined, form({ expectedUpdatedAt: '' })), /Reload/);
  assert.equal(h.writes.length, 0);
  const stale = harness({ count: 0 });
  assert.match(await stale.update(undefined, form()), /changed after/);
});

test('invalid paths, mismatched page kinds and incomplete FAQs cannot be saved', async () => {
  const h = harness();
  for (const extra of [{ path: '/outside' }, { kind: 'CITY' }, { faqQuestion: 'An unanswered question?' }, { seoTitle: 'x'.repeat(61) }]) {
    assert.equal(typeof await h.update(undefined, form(extra)), 'string');
  }
  assert.equal(h.writes.length, 0);
});

test('approved copy and literal placeholders survive saving without changing the URL', async () => {
  const h = harness();
  await assert.rejects(h.update(undefined, form({ alternateNames: ['Secunderabad', 'Secunderabad', 'Twin City'] })),
    error => error.path === '/listing-hubs?path=%2Flistings%2Fcity%2Fhyderabad%2Fsecunderabad&saved=1');
  const saved = JSON.parse(JSON.stringify(h.writes[0]));
  assert.equal(saved.where.path, header.path);
  assert.equal(saved.data.path, undefined);
  assert.equal(saved.data.metaDescription, header.metaDescription);
  assert.equal(saved.data.contentLine, header.contentLine);
  assert.deepEqual(saved.data.alternateNames, ['Secunderabad', 'Twin City']);
});
