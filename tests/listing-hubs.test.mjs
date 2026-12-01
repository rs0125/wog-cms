import test from 'node:test';
import assert from 'node:assert/strict';
import { loader } from './helpers/agent-cms.mjs';

const header = { path: '/listings/city/hyderabad/secunderabad', kind: 'MICROMARKET', name: 'Secunderabad',
  seoTitle: 'Warehouses for Rent in Secunderabad', h1: 'Warehouses for Rent in Secunderabad',
  metaDescription: '{listings} verified warehouses', contentLine: 'Begumpet and Marredpally sit inside this micromarket.',
  faqQuestion: '', faqAnswer: '', alternateNames: [], status: 'PUBLISHED' };

function harness({ denied = false, count = 1 } = {}) {
  const writes = [];
  const reads = [];
  const load = loader({
    '@/lib/auth': { requireUser: async () => { if (denied) throw new Error('unauthenticated'); } },
    '@/lib/prisma': { prisma: { listingHub: {
      updateMany: async value => { writes.push(value); return { count }; },
      findMany: async value => { reads.push(value); return []; },
      findUnique: async value => { reads.push(value); return null; },
    } } },
    'next/navigation': {
      redirect: path => { throw Object.assign(new Error('redirect'), { path }); },
      notFound: () => { throw new Error('not found'); },
    },
    '@/components/CmsLink': { default: () => null },
    '@/components/DeployButton': { default: () => null },
    '@/components/ListingHubForm': { default: () => null },
    '@/lib/deploy': { isDeployConfigured: () => false },
  });
  return { writes, reads, update: load('app/(authed)/listing-hubs/actions.ts').updateListingHub,
    page: load('app/(authed)/listing-hubs/page.tsx').default };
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
  for (const extra of [{ path: '/outside' }, { path: '/listings/city/hyderabad/-invalid' }, { kind: 'CITY' }, { faqQuestion: 'An unanswered question?' }, { seoTitle: 'x'.repeat(61) }]) {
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

test('header list and editor authenticate before reading draft content', async () => {
  const h = harness({ denied: true });
  for (const params of [{}, { path: header.path }]) {
    await assert.rejects(h.page({ searchParams: Promise.resolve(params) }), /unauthenticated/);
  }
  assert.equal(h.reads.length, 0);
});
