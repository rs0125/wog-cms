import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loader } from './helpers/agent-cms.mjs';

const native = loader();
const { SERVICE_SLUGS } = native('lib/service-schema.ts');
const { inspectServicePublication, servicePublicationVersion } = native('lib/service-publication.ts');
const stamp = new Date('2026-12-02T00:00:00.000Z');
// Deliberately omit ALL optional columns, including FAQ/keyword arrays.
const article = slug => ({ slug, title: 'Service page', seoTitle: 'Service | WareOnGo', description: 'Description',
  summary: 'What this service does.', blocks: [{ kind: 'p', text: 'Complete written service content.' }] });
const fixture = () => SERVICE_SLUGS.map(slug => ({ slug, draftContent: article(slug), publishedContent: null, updatedAt: stamp }));

function harness({ rows = fixture(), denied = false, configured = true, conflict = false, relatedMissing = false,
  buildThrows = false, commitUnconfirmed = false, build = { ok: true, jobId: 'fixture-job' } } = {}) {
  let stored = structuredClone(rows), builds = 0, writes = 0;
  const revalidated = [], builtRows = [];
  const load = loader({
    '@/lib/auth': { requireUser: async () => { if (denied) throw new Error('unauthenticated'); } },
    '@/lib/deploy': { deployHookUrl: () => configured ? { ok: true, url: 'unused-fixture' } : { ok: false, error: 'No deploy hook configured.' } },
    '@/lib/site-build': { requestSiteBuild: async () => {
      builds++; builtRows.push(structuredClone(stored));
      if (buildThrows) throw new Error('unexpected deployment failure');
      return build;
    } },
    'next/cache': { revalidatePath: (...args) => revalidated.push(args) },
    '@/lib/prisma': { prisma: { $transaction: async (callback, options) => {
      assert.equal(options.isolationLevel, 'Serializable');
      const draft = structuredClone(stored);
      const result = await callback({
        blog: { findMany: async query => relatedMissing ? [] : query.where.slug.in.map(slug => ({ slug })) },
        servicePage: {
          findMany: async () => draft,
          updateMany: async ({ where, data }) => {
            writes++;
            if (conflict && writes === 2) return { count: 0 };
            const row = draft.find(row => row.slug === where.slug && row.updatedAt.getTime() === where.updatedAt.getTime());
            if (!row) return { count: 0 };
            Object.assign(row, data, { updatedAt: new Date(stamp.getTime() + writes) });
            if (String(row.publishedContent) === 'Prisma.DbNull') row.publishedContent = null;
            return { count: 1 };
          },
        },
      });
      stored = draft;
      if (commitUnconfirmed) throw new Error('connection lost after commit');
      return result;
    } } },
  });
  return {
    publish: (enabled = true, expectedVersion = servicePublicationVersion(rows)) =>
      load('app/(authed)/services/publication-actions.ts').setServicePublication({ enabled, expectedVersion }),
    state: () => ({ rows: stored, builds, writes, revalidated, builtRows }),
  };
}

test('one publication toggle accepts missing optional columns and publishes all 23 pages before one build', async () => {
  const h = harness();
  const result = await h.publish();
  assert.equal(result.ok, true);
  assert.equal(result.published, true);
  assert.equal(result.buildStarted, true);
  assert.equal(h.state().builds, 1);
  assert.equal(h.state().writes, 23);
  assert.ok(h.state().builtRows[0].every(row => row.publishedContent));
  for (const row of h.state().rows) {
    assert.equal(row.publishedContent.slug, row.slug);
    assert.equal(row.publishedContent.author, null);
    assert.equal(row.publishedContent.thumbnail, null);
    assert.deepEqual(row.publishedContent.faqs, []);
    assert.deepEqual(row.publishedContent.keywords, []);
    assert.equal(row.publishedContent.dateModified, null);
    assert.deepEqual(row.draftContent, row.publishedContent);
  }
  assert.deepEqual(h.state().revalidated, [['/services'], ['/services/[slug]', 'page']]);
});

test('missing or incomplete required content prevents every write and deploy request', async () => {
  for (const rows of [fixture().slice(1), fixture().map((row, i) => i ? row : { ...row, draftContent: { ...row.draftContent, blocks: [] } })]) {
    const h = harness({ rows });
    const result = await h.publish();
    assert.equal(result.ok, false);
    assert.equal(result.issues[0].slug, SERVICE_SLUGS[0]);
    assert.equal(h.state().writes, 0);
    assert.equal(h.state().builds, 0);
  }
});

test('authentication, deploy configuration and stale review prevent publication', async () => {
  const denied = harness({ denied: true });
  await assert.rejects(denied.publish(), /unauthenticated/);
  assert.equal(denied.state().writes, 0);
  for (const [h, version] of [[harness({ configured: false }), undefined], [harness(), '0'.repeat(64)]]) {
    assert.equal((await h.publish(true, version)).ok, false);
    assert.equal(h.state().writes, 0);
    assert.equal(h.state().builds, 0);
  }
});

test('an editor conflict rolls back the whole collection and never deploys a partial publication', async () => {
  const h = harness({ conflict: true });
  assert.equal((await h.publish()).ok, false);
  assert.ok(h.state().rows.every(row => row.publishedContent === null));
  assert.equal(h.state().builds, 0);
});

test('the toggle preserves private drafts when unpublishing and triggers removal in one build', async () => {
  const rows = fixture().map(row => ({ ...row, publishedContent: article(row.slug) }));
  const h = harness({ rows });
  const result = await h.publish(false);
  assert.equal(result.ok, true);
  assert.equal(result.published, false);
  assert.equal(result.buildStarted, true);
  assert.equal(h.state().writes, 23);
  assert.equal(h.state().builds, 1);
  h.state().rows.forEach((row, i) => {
    assert.deepEqual(row.draftContent, rows[i].draftContent);
    assert.equal(row.publishedContent, null);
  });
});

test('deployment rejection preserves approved content and reports that the live site has not changed yet', async () => {
  const h = harness({ build: { ok: false, status: 504, error: 'Check deployment status before retrying.' } });
  const result = await h.publish();
  assert.equal(result.ok, true);
  assert.equal(result.published, true);
  assert.equal(result.buildStarted, false);
  assert.match(result.message, /could not be confirmed/);
  assert.match(result.message, /only after a successful build/);
  assert.ok(h.state().rows.every(row => row.publishedContent));
});

test('invalid related selections cannot enter an approved collection', async () => {
  const rows = fixture().map(row => ({ ...row, draftContent: { ...row.draftContent, related: ['missing-blog'] } }));
  const h = harness({ rows, relatedMissing: true });
  assert.equal((await h.publish()).ok, false);
  assert.equal(h.state().writes, 0);
  assert.equal(h.state().builds, 0);
});

function renderToggle(props = {}) {
  const load = loader({
    'next/navigation': { useRouter: () => ({ refresh() {} }) },
    '@/app/(authed)/services/publication-actions': { setServicePublication() { throw new Error('Must not publish while rendering'); } },
    '@/app/(authed)/deploy-actions': { triggerSiteBuild() { throw new Error('Must not deploy while rendering'); } },
  });
  const Toggle = load('components/ServicePublicationToggle.tsx').default;
  return renderToStaticMarkup(createElement(Toggle, { publishedCount: 0, navigationReady: false, ready: 23, total: 23,
    expectedVersion: servicePublicationVersion(fixture()), configured: true, hasDraftChanges: false, pendingDeployment: false, ...props }));
}

test('a new optional field never counts as missing required content in the readiness UI', () => {
  assert.equal(inspectServicePublication(fixture()).ready, 23);
  assert.match(renderToggle({ ready: 22 }), /role="switch"[^>]* disabled=""/);
  assert.doesNotMatch(renderToggle(), /role="switch"[^>]* disabled=""/);
  assert.match(renderToggle(), /Optional fields can be left blank/);
});

test('partial publication remains visible and removable even with unfinished drafts', async () => {
  const html = renderToggle({ publishedCount: 2, ready: 0 });
  assert.match(html, /role="switch" aria-checked="false"/);
  assert.match(html, /role="switch"[^>]* disabled=""/);
  assert.match(html, /<button[^>]*class="cms-btn-danger mt-4">Remove all service pages<\/button>/);
  assert.match(html, /2 of 23 pages are approved, but the collection is incomplete/);
  const rows = fixture().slice(0, 2).map(row => ({ ...row, draftContent: { ...row.draftContent, blocks: [] }, publishedContent: article(row.slug) }));
  const h = harness({ rows });
  assert.equal((await h.publish(false)).ok, true);
  assert.ok(h.state().rows.every(row => row.publishedContent === null));
  assert.deepEqual(h.state().rows.map(row => row.draftContent), rows.map(row => row.draftContent));
  assert.equal(h.state().builds, 1);
});

test('pending removal can still be deployed after a refresh, without republishing drafts', () => {
  const html = renderToggle({ ready: 0, pendingDeployment: true });
  assert.match(html, /role="switch"[^>]* disabled=""/);
  assert.match(html, /<button[^>]*class="cms-btn-primary">Deploy approved changes<\/button>/);
  assert.match(html, /<details[^>]*open=""/);
  assert.doesNotMatch(renderToggle(), /<details[^>]*open=""/);
  assert.match(renderToggle({ publishedCount: 23, navigationReady: true }), /Deployment help and retries/);
});

test('a thrown deployment error after commit preserves approval and provides a truthful retry result', async () => {
  const h = harness({ buildThrows: true });
  const result = await h.publish();
  assert.equal(result.ok, true);
  assert.equal(result.buildStarted, false);
  assert.ok(h.state().rows.every(row => row.publishedContent));
  assert.equal(h.state().revalidated.length, 2);
  assert.match(result.message, /only after a successful build/);
});

test('an unconfirmed commit never falsely promises that no content changed', async () => {
  const h = harness({ commitUnconfirmed: true });
  const result = await h.publish();
  assert.equal(result.ok, false);
  assert.match(result.error, /Could not confirm/);
  assert.doesNotMatch(result.error, /No pages were changed/);
  assert.ok(h.state().rows.every(row => row.publishedContent));
  assert.equal(h.state().builds, 0);
});

test('repeat submission of the same reviewed revisions cannot trigger a second build', async () => {
  const h = harness();
  assert.equal((await h.publish()).ok, true);
  assert.equal((await h.publish()).ok, false);
  assert.equal(h.state().builds, 1);
  assert.equal(h.state().writes, 23);
});

test('every required slot and every required field participates in readiness', async () => {
  for (const slug of SERVICE_SLUGS) {
    const h = harness({ rows: fixture().filter(row => row.slug !== slug) });
    const result = await h.publish();
    assert.equal(result.ok, false);
    assert.equal(result.issues[0].slug, slug);
    assert.equal(h.state().writes, 0);
    assert.equal(h.state().builds, 0);
  }
  for (const field of ['title', 'seoTitle', 'description', 'summary']) {
    const rows = fixture(); rows[0].draftContent[field] = ' \n\t ';
    assert.equal(inspectServicePublication(rows).complete, false, field);
  }
});

test('an incorrectly identified or malformed optional field cannot bypass collection approval', async () => {
  for (const change of [{ slug: SERVICE_SLUGS[1] }, { thumbnail: { url: 'javascript:alert(1)' } }, { dateModified: 'not-a-date' }]) {
    const rows = fixture(); Object.assign(rows[0].draftContent, change);
    const h = harness({ rows });
    assert.equal((await h.publish()).ok, false);
    assert.equal(h.state().writes, 0);
    assert.equal(h.state().builds, 0);
  }
});
