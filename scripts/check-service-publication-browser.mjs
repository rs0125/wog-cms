// Real React components and CSS, isolated in-memory actions. No production API,
// credentials, content writes, uploads or deploy hooks are used by this check.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { loader } from '../tests/helpers/agent-cms.mjs';

const root = path.resolve(import.meta.dirname, '..');
const workspace = process.env.WAREONGO_WORKSPACE_ROOT || path.resolve(root, '..');
const require = createRequire(path.join(root, 'package.json'));
const { build } = createRequire(path.join(workspace, 'wareongo-website/package.json'))('esbuild');
const { chromium, expect } = createRequire(path.join(workspace, 'wareongo-evals/package.json'))('@playwright/test');
const out = await fs.mkdtemp(path.join(os.tmpdir(), 'wareongo-service-publication-'));
console.log('Browser artifacts: ' + out);
const { SERVICE_SLUGS, servicePublishSchema } = loader()('lib/service-schema.ts');
const site = await import(path.join(workspace, 'wareongo-website/scripts/lib/service-content.mjs'));
assert.deepEqual(SERVICE_SLUGS, site.SERVICE_SLUGS);
for (const optional of [{}, { author: 'WareOnGo Team', related: ['warehouse-guide'], datePublished: '2026-12-02',
  dateModified: '2026-12-02', sortOrder: 2, thumbnail: { url: 'https://example.test/image.webp', alt: 'Warehouse', width: 1200, height: 900 } }]) {
  const pages = SERVICE_SLUGS.map(slug => servicePublishSchema.parse({ slug, title: 'Service', seoTitle: 'Service | WareOnGo',
    description: 'Service description.', summary: 'Service introduction.', blocks: [{ kind: 'p', text: 'Written service content.' }], ...optional }));
  assert.equal(site.validateServicePages(pages).length, 23);
  assert.equal(site.serviceNavigationReady(pages), true);
  assert.equal(site.serviceNavigationReady(pages.slice(1)), false);
}
console.log('PASS: CMS-to-website catalog and required/optional publication contract');
const mocks = {
  '@/app/(authed)/services/publication-actions': 'export const setServicePublication = input => window.serviceTest.publish(input);',
  '@/app/(authed)/deploy-actions': 'export const triggerSiteBuild = () => window.serviceTest.deploy();',
  '@/app/(authed)/writing-actions': 'export const checkWritingImport = () => {throw new Error("Import forbidden in browser fixture");};',
  'next/navigation': 'export const useRouter = () => ({refresh: () => window.serviceTest.refresh()});',
  'next/link': `import {createElement} from ${JSON.stringify(require.resolve('react'))}; export const useLinkStatus=()=>({pending:false}); export default function Link({prefetch,children,...props}){return createElement('a',props,children);}`,
};
await build({ entryPoints: [path.join(root, 'tests/fixtures/service-publication-browser.tsx')], outfile: path.join(out, 'app.js'),
  bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', tsconfig: path.join(root, 'tsconfig.json'),
  define: { 'process.env.NODE_ENV': '"development"', 'process.env': '{}' }, plugins: [{ name: 'isolate-server-actions', setup(build) {
    build.onResolve({ filter: /^(?:@\/app\/|next\/)/ }, args => {
      if (!Object.hasOwn(mocks, args.path)) throw new Error(`Unmocked server import: ${args.path}`);
      return { path: args.path, namespace: 'fixture' };
    });
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ resolveDir: root, contents: mocks[args.path] }));
  } }] });
const css = await require('postcss')([require('@tailwindcss/postcss')({ base: root })]).process(
  await fs.readFile(path.join(root, 'app/globals.css'), 'utf8'), { from: path.join(root, 'app/globals.css') });
await fs.writeFile(path.join(out, 'app.css'), css.css);
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (['/app.js', '/app.css'].includes(pathname)) {
    res.setHeader('Content-Type', pathname.endsWith('.css') ? 'text/css' : 'text/javascript');
    res.end(await fs.readFile(path.join(out, pathname.slice(1))));
  } else {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
  }
});
let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/google/chrome/chrome',
    headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const open = async (query = '') => {
    if (page.url().startsWith(origin)) await page.evaluate(() => sessionStorage.clear());
    await page.goto(`${origin}/?${query}`);
    await expect(page.getByRole('heading', { name: 'Services', exact: true })).toBeVisible();
  };
  const toggle = page.getByRole('switch', { name: 'Publish Service Pages' });
  const deploy = page.getByRole('button', { name: 'Deploy approved changes', exact: true });
  for (const width of [320, 390, 834, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await open();
    await expect(toggle).toBeEnabled();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await toggle.evaluate(element => element.getBoundingClientRect().height >= 44));
    await page.screenshot({ path: path.join(out, `publication-${width}.png`), fullPage: true });
  }
  for (const scenario of ['incomplete', 'unconfigured']) { await open(`scenario=${scenario}`); await expect(toggle).toBeDisabled(); }
  await open(); await toggle.focus(); await page.keyboard.press('Space');
  await expect(toggle).toBeDisabled();
  await expect(toggle).toBeChecked(); await expect(toggle).toBeEnabled();
  assert.equal(await page.evaluate(() => serviceTest.calls.length), 1);
  await expect(page.getByRole('status')).toContainText('when the build finishes');
  await toggle.click(); await expect(toggle).not.toBeChecked(); await expect(toggle).toBeEnabled();
  assert.deepEqual(await page.evaluate(() => serviceTest.calls.map(call => call.enabled)), [true, false]);
  console.log('PASS: responsive layout, keyboard toggle, optional fields, incomplete/configuration gates and publish/remove');

  await open('scenario=partial'); await expect(toggle).not.toBeChecked(); await expect(toggle).toBeDisabled();
  await expect(page.getByText(/2 of 23 pages are approved/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove all service pages' }).click();
  await expect(page.getByRole('status')).toBeVisible(); await expect(toggle).not.toBeChecked();
  await open('scenario=partial-ready'); await expect(toggle).not.toBeChecked(); await toggle.click();
  await expect(page.getByRole('status')).toBeVisible();
  assert.equal(await page.evaluate(() => serviceTest.calls[0].enabled), true);
  await open('scenario=published'); await page.getByRole('button', { name: 'Publish saved changes' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  assert.equal(await page.evaluate(() => serviceTest.calls[0].enabled), true);
  console.log('PASS: partially approved collections remain removable, and complete drafts can publish together');

  await open('scenario=published&build-fails'); await toggle.click();
  await expect(toggle).not.toBeChecked(); await expect(deploy).toBeVisible();
  await page.reload(); await expect(deploy).toBeVisible(); await deploy.click();
  await expect(deploy).toBeDisabled(); await expect(page.getByRole('status')).toContainText('Build started');
  assert.equal(await page.evaluate(() => serviceTest.calls.length), 0);
  assert.equal(await page.evaluate(() => serviceTest.deploys), 1);
  await expect(deploy).toBeHidden();
  // The hook can accept a build which fails later. A fresh screen must still
  // offer a retry without approving drafts or toggling the collection again.
  await page.reload(); await page.getByText('Deployment help and retries', { exact: true }).click();
  await expect(deploy).toBeVisible(); await deploy.click();
  await expect(page.getByRole('status')).toContainText('Build started');
  assert.equal(await page.evaluate(() => serviceTest.calls.length), 0);
  await open('scenario=removal&retry-fails'); await deploy.click();
  await expect(page.getByRole('alert')).toContainText('could not be confirmed'); await expect(deploy).toBeEnabled();
  await open('response-lost'); await toggle.click();
  await expect(page.getByRole('alert')).toContainText('could not be confirmed'); await expect(toggle).toBeChecked();
  assert.equal(await page.evaluate(() => serviceTest.refreshes), 1);
  await expect(deploy).toBeVisible();
  await open('stale'); await toggle.click(); await expect(page.getByRole('alert')).toContainText('changed after you opened');
  await expect(toggle).not.toBeChecked();
  console.log('PASS: removal/later-build retries after reload, failed retry retention, lost responses and stale revisions');

  await open('editor');
  await page.getByLabel('Author (optional)', { exact: true }).fill('WareOnGo Team');
  await page.getByLabel('First published', { exact: true }).fill('2026-12-02');
  await page.getByLabel('Last updated', { exact: true }).fill('');
  await page.getByLabel('Sort order', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByLabel('Page heading', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Author (optional)', { exact: true })).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('Your edits are still here');
  await expect(page.getByLabel('Author (optional)', { exact: true })).toHaveValue('WareOnGo Team');
  const saved = await page.evaluate(() => serviceTest.saves[0].content);
  assert.equal(saved.author, 'WareOnGo Team'); assert.equal(saved.datePublished, '2026-12-02');
  assert.equal(saved.dateModified, null); assert.equal(saved.thumbnail, null); assert.equal(saved.sortOrder, 2);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(out, `editor-${width}.png`), fullPage: true });
  }
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(out, 'result.json'), JSON.stringify({ passed: true, browserErrors: errors }, null, 2));
  console.log('PASS: blog fields, save payload, pending editor lock and failure retention; no browser errors');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
