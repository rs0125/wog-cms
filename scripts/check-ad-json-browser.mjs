// Real production CMS + PostgreSQL audit. Never loads a production .env or deploy hook.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
import { createMicromarketAdTemplate } from '../lib/micromarket-ad-content.mjs';
const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { PrismaClient, Prisma } = require('@prisma/client');
const { chromium, expect } = createRequire(path.resolve(root, '../wareongo-evals/package.json'))('@playwright/test');
const url = process.env.CMS_TEST_DATABASE_URL;
assert.ok(url, 'Set CMS_TEST_DATABASE_URL to disposable local PostgreSQL.');
const target = new URL(url);
assert.ok(['127.0.0.1', 'localhost'].includes(target.hostname));
assert.equal(target.username, 'cms_test');
assert.equal(target.pathname, '/cms_micromarket_ad_test');
const db = new PrismaClient({ datasources: { db: { url } } });
const work = await fs.mkdtemp('/tmp/wareongo-ad-json-e2e-');
const cms = path.join(work, 'cms');
const listener = http.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening');
const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const env = { ...process.env, NODE_ENV: 'production', DATABASE_URL: url,
  SESSION_SECRET: 'isolated-ad-json-test-secret-over-32-characters', CMS_ALLOWED_EMAILS: 'reviewer@example.test',
  WEBSITE_DEPLOY_HOOK_URL: '', WEBSITE_PREVIEW_ORIGIN: origin, NEXT_TELEMETRY_DISABLED: '1', WAREONGO_API_BASE: origin };
const results = [], errors = [], externalWrites = [], children = [];
const log = await fs.open(path.join(work, 'build.log'), 'w');
let browser;
const start = args => { const child = spawn(process.execPath, args, { cwd: cms, env, stdio: ['ignore', log.fd, log.fd] }); children.push(child); return child; };
try {
  const backend = path.resolve(root, '../WareOnGo-Website-Backend');
  const [schema] = await db.$queryRaw`SELECT to_regclass('"MicromarketAdPage"')::text AS name`;
  if (!schema.name) {
    for (const file of ['20261014_micromarket_ad_pages.sql', '20261014_area_ad_pages.sql', '20261022_hyderabad_sheds_ad_pages.sql']) {
      execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'execute', '--file', 'scripts/sql/' + file, '--url', url], { cwd: backend, stdio: 'pipe' });
    }
  }
  const seeds = [];
  for (const file of await fs.readdir(path.join(root, 'content/micromarket-ad-pages'))) {
    const content = JSON.parse(await fs.readFile(path.join(root, 'content/micromarket-ad-pages', file), 'utf8')); seeds.push(content);
    await db.micromarketAdPage.update({ where: { citySlug_slug: { citySlug: content.citySlug, slug: content.slug } }, data: { draftContent: content, publishedContent: content, deployedContent: content } });
  }
  await fs.cp(root, cms, { recursive: true, filter: file => !path.relative(root, file).split(path.sep).some(part => ['node_modules', '.git', '.next', '.vercel'].includes(part) || part.startsWith('.env')) });
  await fs.symlink(path.join(root, 'node_modules'), path.join(cms, 'node_modules'), 'dir');
  // Use the same bundled font locally so the build needs no Google Fonts request.
  await fs.mkdir(path.join(cms, 'public/fonts'), { recursive: true });
  await fs.copyFile(path.resolve(root, '../wareongo-website/src/assets/fonts/montserrat-v31-normal-latin.woff2'), path.join(cms, 'public/fonts/montserrat.woff2'));
  const layout = path.join(cms, 'app/layout.tsx');
  await fs.writeFile(layout, (await fs.readFile(layout, 'utf8')).replace("import { Montserrat } from 'next/font/google';", "import localFont from 'next/font/local';").replace(/Montserrat\(\{[\s\S]*?\}\)/, "localFont({ src: '../public/fonts/montserrat.woff2', weight: '100 900', variable: '--font-montserrat', display: 'swap' })"));
  console.log('Building production CMS at ' + work);
  const [code] = await once(start(['node_modules/next/dist/bin/next', 'build', '--webpack']), 'exit');
  assert.equal(code, 0, 'Production build failed; see ' + work + '/build.log');
  results.push('Production Next.js build and type checks');
  start(['node_modules/next/dist/bin/next', 'start', '-p', String(port), '-H', '127.0.0.1']);
  for (let i = 0; ; i++) { try { await fetch(origin); break; } catch (error) { if (i > 100) throw error; await new Promise(r => setTimeout(r, 100)); } }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await ctx.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    if (!['GET', 'HEAD'].includes(route.request().method())) externalWrites.push(route.request().url());
    return route.abort();
  });
  const payload = Buffer.from(JSON.stringify({ e: 'reviewer@example.test', n: 'JSON Reviewer' })).toString('base64url');
  const signature = createHmac('sha256', env.SESSION_SECRET).update(payload).digest('base64url');
  await ctx.addCookies([{ name: 'cms_session', value: `${payload}.${signature}`, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage(); page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const editorPath = p => `/ad-pages/micromarkets/${p.citySlug}/${p.slug}`;
  const read = p => db.micromarketAdPage.findUniqueOrThrow({ where: { citySlug_slug: { citySlug: p.citySlug, slug: p.slug } } });
  const open = async p => {
    await page.goto(origin + editorPath(p));
    await page.waitForFunction(() => { const input = document.querySelector('#copy-heroHeading'); return input && Object.keys(input).some(k => k.startsWith('__reactProps$')); });
  };
  const upload = raw => page.getByLabel('Choose ad page JSON').setInputFiles({ name: 'page.json', mimeType: 'application/json', buffer: Buffer.from(typeof raw === 'string' ? raw : JSON.stringify(raw)) });
  const apply = () => page.getByRole('button', { name: 'Apply selected changes', exact: true }).click();
  const importer = page.getByRole('region', { name: 'Import ad page JSON' });
  for (const seed of seeds) {
    await open(seed);
    const before = await read(seed);
    await page.getByText('Writing template and schema', { exact: true }).click();
    const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download current copy', exact: true }).click();
    const content = JSON.parse(await fs.readFile(await (await download).path(), 'utf8'));
    assert.deepEqual(content, seed);
    content.copy.heroHeading = 'Imported ' + seed.slug;
    content.copy.introText = 'Imported introduction with {listings} spaces.';
    content.faqs[0].a = 'Imported local answer.';
    if (content.rentGuide.sections) content.rentGuide.sections[0].body = 'Imported rent section.';
    await upload(content);
    await expect(importer.getByRole('button', { name: 'Apply selected changes' })).toBeDisabled();
    for (const checkbox of await importer.getByRole('checkbox').all()) await checkbox.check();
    await apply();
    await expect(page.locator('#copy-heroHeading')).toHaveValue(content.copy.heroHeading);
    assert.deepEqual((await read(seed)).draftContent, seed, 'Applying must not save automatically');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click(); await page.waitForURL(/saved=draft/);
    const draft = await read(seed);
    assert.deepEqual(draft.draftContent, content); assert.deepEqual(draft.publishedContent, before.publishedContent);
    await page.getByRole('button', { name: 'Save for next build', exact: true }).click(); await page.waitForURL(/saved=publish/);
    assert.deepEqual((await read(seed)).publishedContent, content);
    await page.reload(); await expect(page.locator('#copy-introText')).toHaveValue(content.copy.introText);
    results.push(`${seed.citySlug}/${seed.slug}: download, upload, explicit review, private draft, publish, reload`);
  }
  const seed = seeds.find(p => p.slug === 'peenya');
  await open(seed);
  const current = (await read(seed)).draftContent;
  for (const [raw, message] of [['{bad', /Could not read/], [' '.repeat(64001), /under 64 KB/], [{ ...current, name: 'Wrong page' }, /different page/], [{ ...current, mapBylines: current.mapBylines.slice().reverse() }, /Map locations/], [{ ...current, area: { whereItIs: 'Changed shape' } }, /structure/], [{ ...current, copy: { ...current.copy, heroHeading: '<script>oops</script>' } }, /not HTML/]]) {
    await upload(raw); await expect(importer.getByRole('alert')).toContainText(message);
    await expect(importer.getByRole('button', { name: 'Apply selected changes' })).toHaveCount(0);
    await expect(page.locator('#copy-heroHeading')).toHaveValue(current.copy.heroHeading);
  }
  await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
  results.push('Invalid JSON, oversized files, wrong identity, map changes, layout changes and HTML rejected without losing edits');
  const candidate = structuredClone(current); candidate.copy.heroHeading = 'Replacement heading'; candidate.copy.introText = 'Pasted introduction';
  await page.getByRole('button', { name: 'Paste JSON', exact: true }).click();
  await page.getByLabel('Page JSON', { exact: true }).fill(JSON.stringify(candidate));
  const replaceHeading = importer.getByRole('checkbox', { name: 'Replace Main heading', exact: true });
  await replaceHeading.check();
  await page.locator('#copy-heroHeading').fill('Manual edit during review');
  await expect(replaceHeading).not.toBeChecked();
  await importer.getByRole('checkbox', { name: 'Replace Intro text (optional)', exact: true }).check(); await apply();
  await expect(page.locator('#copy-heroHeading')).toHaveValue('Manual edit during review');
  await expect(page.locator('#copy-introText')).toHaveValue('Pasted introduction');
  await page.locator('#copy-heroHeading').fill('Later manual edit');
  await page.getByRole('button', { name: 'Undo last import', exact: true }).click();
  await expect(page.locator('#copy-introText')).toHaveValue(current.copy.introText);
  await expect(page.locator('#copy-heroHeading')).toHaveValue('Later manual edit');
  results.push('Paste, selective replacement, stale selection invalidation and undo preserve manual edits');
  // A cancelled read resolving late must not resurrect an old file.
  await page.evaluate(() => { const text = File.prototype.text; window.fileReads = []; File.prototype.text = function() { return new Promise((resolve, reject) => window.fileReads.push({ resolve: () => text.call(this).then(resolve), reject: () => reject(new Error('Unreadable file')) })); }; });
  await upload(candidate); await expect(importer.getByRole('status')).toHaveText('Reading JSON…');
  await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
  await upload({ ...candidate, copy: { ...candidate.copy, introText: 'Newest file' } });
  await page.evaluate(() => window.fileReads[1].resolve());
  await expect(importer.getByText('Newest file', { exact: true })).toBeVisible();
  await page.evaluate(() => window.fileReads[0].resolve());
  await importer.getByRole('checkbox', { name: 'Replace Intro text (optional)', exact: true }).check(); await apply();
  await expect(page.locator('#copy-introText')).toHaveValue('Newest file');
  await upload(candidate); await page.evaluate(() => window.fileReads[2].reject());
  await expect(importer.getByRole('alert')).toContainText('Could not read that file');
  results.push('Cancelled and failed file reads cannot apply stale content');
  await open(seed);
  await upload(candidate); for (const checkbox of await importer.getByRole('checkbox').all()) await checkbox.check(); await apply();
  // Simulate another editor saving after this browser loaded its revision.
  const newer = structuredClone(current); newer.copy.heroHeading = 'Another editor saved this';
  await db.micromarketAdPage.update({ where: { citySlug_slug: { citySlug: seed.citySlug, slug: seed.slug } }, data: { draftContent: newer } });
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('changed after you opened');
  await expect(page.locator('#copy-heroHeading')).toHaveValue(candidate.copy.heroHeading);
  assert.equal((await read(seed)).draftContent.copy.heroHeading, newer.copy.heroHeading);
  results.push('Real save conflict retains imported edits and preserves the newer database revision');
  const fresh = createMicromarketAdTemplate({ citySlug: 'bengaluru', slug: 'json-test-area', name: 'JSON Test Area' });
  await db.micromarketAdPage.upsert({ where: { citySlug_slug: { citySlug: fresh.citySlug, slug: fresh.slug } },
    create: { citySlug: fresh.citySlug, slug: fresh.slug, name: fresh.name, draftContent: fresh },
    update: { draftContent: fresh, publishedContent: Prisma.DbNull, deployedContent: Prisma.DbNull } });
  await open(fresh);
  const completed = structuredClone(fresh); completed.area = { whereItIs: 'Local connections.', whoItSuits: 'Local businesses.' }; completed.rentGuide = { intro: 'Rents from {rentRange}.', description: 'Local rent explanation.' }; completed.faqs.forEach(faq => { faq.a = 'Local answer.'; });
  await upload(completed); for (const checkbox of await importer.getByRole('checkbox').all()) await checkbox.check(); await apply();
  await page.getByRole('button', { name: 'Save for next build', exact: true }).click(); await page.waitForURL(/saved=publish/);
  assert.deepEqual((await read(fresh)).publishedContent, completed);
  results.push('New campaign: incomplete template filled by JSON and published through real CMS');
  const hyderabad = seeds.find(p => p.slug === 'hyderabad');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await open(hyderabad);
    const content = (await read(hyderabad)).draftContent; content.copy.introText = 'Mobile import review '.repeat(40);
    await upload(content); await expect(importer.getByRole('checkbox')).toBeVisible();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await importer.screenshot({ path: path.join(work, `review-${width}.png`) });
  }
  results.push('Mobile 390px and 320px: JSON review fits without horizontal overflow');
  assert.deepEqual(errors, []); assert.deepEqual(externalWrites, []);
  await fs.writeFile(path.join(work, 'results.json'), JSON.stringify({ passed: results.length, results, errors, externalWrites }, null, 2));
  console.log(`${results.length} E2E checks passed. Evidence: ${work}`);
} catch (error) {
  await fs.writeFile(path.join(work, 'results.json'), JSON.stringify({ passed: results.length, results, errors, externalWrites, failure: error.stack }, null, 2));
  throw error;
} finally {
  await browser?.close(); children.forEach(child => child.kill()); await db.$disconnect(); await log.close();
}
