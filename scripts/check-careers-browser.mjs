// Exercise the real editor and website preview with isolated, in-memory saves.
// No login, production data, form submission, or deployment requests are made.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const siteRoot = path.resolve(root, '../wareongo-website');
const require = createRequire(path.join(root, 'package.json'));
const siteRequire = createRequire(path.join(siteRoot, 'package.json'));
const { build } = siteRequire('esbuild');
const { chromium, expect } = createRequire(path.resolve(root, '../wareongo-evals/package.json'))('@playwright/test');
const { createServer: createViteServer } = await import(path.join(siteRoot, 'node_modules/vite/dist/node/index.js'));
const out = await fs.mkdtemp(path.join(os.tmpdir(), 'wareongo-careers-editor-'));
console.log('Editor artifacts: ' + out);
const initial = JSON.parse(await fs.readFile(path.join(root, 'content/careers.json'), 'utf8'));

await build({ entryPoints: [path.join(root, 'tests/fixtures/careers-browser.tsx')], outfile: path.join(out, 'app.js'), bundle: true,
  platform: 'browser', format: 'iife', jsx: 'automatic', tsconfig: path.join(root, 'tsconfig.json'),
  define: { 'process.env.NODE_ENV': '"development"', 'process.env': '{}' }, plugins: [{ name: 'isolate-actions', setup(build) {
    build.onResolve({ filter: /^@\/app\/\(authed\)\/deploy-actions$/ }, () => ({ path: 'deploy', namespace: 'fixture' }));
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: 'navigation', namespace: 'fixture' }));
    build.onResolve({ filter: /^next\/link$/ }, () => ({ path: 'link', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ resolveDir: root, contents: args.path === 'deploy'
      ? `export async function triggerSiteBuild(){throw new Error('Deployment forbidden in editor tests');}`
      : args.path === 'link' ? `import { createElement } from ${JSON.stringify(require.resolve('react'))}; export const useLinkStatus=()=>({pending:false}); export default function Link({prefetch,children,...props}){return createElement('a',props,children);}`
      : `export const useRouter=()=>({refresh(){},push(){}});` }));
  } }] });
const css = await require('postcss')([require('@tailwindcss/postcss')({ base: root })]).process(await fs.readFile(path.join(root, 'app/globals.css'), 'utf8'), { from: path.join(root, 'app/globals.css') });
await fs.writeFile(path.join(out, 'app.css'), css.css);

const portProbe = createServer();
await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
// The website's Tailwind 3 config resolves from the working directory.
process.chdir(siteRoot);
const site = await createViteServer({ root: siteRoot, logLevel: 'error', server: { host: '127.0.0.1', port, strictPort: true } });
let browser, server;
try {
  await site.listen();
  const websiteOrigin = `http://127.0.0.1:${port}`;
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (['/app.js', '/app.css'].includes(pathname)) {
      res.setHeader('Content-Type', pathname.endsWith('.css') ? 'text/css' : 'text/javascript');
      res.end(await fs.readFile(path.join(out, pathname.slice(1))));
    } else if (pathname === '/font.woff2') {
      res.setHeader('Content-Type', 'font/woff2'); res.end(await fs.readFile(path.join(siteRoot, 'src/assets/fonts/montserrat-v31-normal-latin.woff2')));
    } else {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><style>@font-face{font-family:Montserrat;src:url('/font.woff2');font-weight:100 900}:root{--font-montserrat:Montserrat}</style></head><body><div id="root"></div><script>window.careersTest={websiteOrigin:${JSON.stringify(websiteOrigin)},saves:[],delay:300}</script><script src="/app.js"></script></body></html>`);
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => [origin, websiteOrigin].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
  const open = async (query = '') => { await page.goto(`${origin}/?${query}`); await expect(page.getByLabel('Role title', { exact: true })).toBeVisible(); await page.evaluate(() => document.fonts.ready); };
  const saves = () => page.evaluate(() => window.careersTest.saves);
  const draft = page.getByRole('button', { name: 'Save draft', exact: true });
  const publish = page.getByRole('button', { name: 'Save for next build', exact: true });
  const deploy = page.getByRole('button', { name: 'Deploy website', exact: true });

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await open();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await expect(page.getByLabel('Role title', { exact: true })).toHaveCSS('font-size', '16px');
    for (const button of await page.locator('button:visible').all()) assert.ok(await button.evaluate(el => el.getBoundingClientRect().height >= 44));
    await expect(page.getByRole('list', { name: 'Chips for Marketing Intern' }).locator('li')).toHaveText(['Bangalore / Hybrid', 'Full-time internship', '3 months', '₹25,000 / month']);
    await page.screenshot({ path: path.join(out, `editor-${width}.png`), fullPage: true });
  }
  console.log('PASS: 320/390/768/1440px layouts, shared typography, chip summary and touch targets');

  await expect(deploy).toBeEnabled();
  await page.getByRole('textbox', { name: /^Duration/ }).fill('6 months');
  await page.getByRole('textbox', { name: /^Stipend \/ compensation/ }).fill('₹30,000 / month');
  await expect(deploy).toBeDisabled();
  await expect(page.getByRole('list', { name: 'Chips for Marketing Intern' }).locator('li')).toHaveText(['Bangalore / Hybrid', 'Full-time internship', '6 months', '₹30,000 / month']);
  await page.getByRole('button', { name: 'Clear duration', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /^Duration/ })).toBeFocused();
  await expect(page.getByRole('list', { name: 'Chips for Marketing Intern' }).locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('.career-role__badge')).toHaveText(['Bangalore / Hybrid', 'Full-time internship', '₹30,000 / month']);
  await expect(frame.getByRole('link', { name: 'Apply for Marketing Intern' })).toHaveAttribute('href', initial.roles[0].applyUrl);
  await page.getByRole('button', { name: 'Mobile 390px', exact: true }).click();
  await expect(page.locator('iframe')).toHaveCSS('width', '390px');
  await expect(frame.locator('.career-role__badge')).toHaveCount(3);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /^Stipend \/ compensation/ })).toHaveValue('₹30,000 / month');
  console.log('PASS: chip editing/clearing, focus, unsaved-change deployment guard and actual desktop/mobile website previews');

  await page.getByLabel('Application link', { exact: true }).fill('http://example.test/apply');
  await publish.click();
  await expect(page.getByLabel('Application link', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Application link', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  assert.equal((await saves()).length, 0);
  await page.getByLabel('Application link', { exact: true }).fill('');
  await page.getByText('Fallback Application Email', { exact: true }).click();
  await page.getByLabel('Fallback email', { exact: false }).fill('hiring@example.com');
  await publish.click();
  await expect(publish).toBeDisabled();
  await expect(page.getByLabel('Role title', { exact: true })).toBeDisabled();
  await expect(page.getByText('Simulated save failure. Your edits are still here.')).toBeVisible();
  const saved = (await saves()).at(-1);
  assert.equal(saved.intent, 'publish'); assert.equal(saved.content.roles[0].duration, '');
  assert.equal(saved.content.roles[0].compensation, '₹30,000 / month'); assert.equal(saved.content.applicationEmail, 'hiring@example.com');
  await expect(page.getByRole('textbox', { name: /^Stipend \/ compensation/ })).toHaveValue('₹30,000 / month');
  console.log('PASS: link validation, email fallback, pending controls and failed-save retention');

  await open();
  await page.getByRole('button', { name: '+ Add role', exact: true }).click();
  const titles = page.getByLabel('Role title', { exact: true });
  await expect(titles).toHaveCount(2); await expect(titles.nth(1)).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'Open for applications' }).nth(1)).not.toBeChecked();
  await draft.click();
  await expect(page.getByText('Simulated save failure. Your edits are still here.')).toBeVisible();
  assert.equal((await saves()).at(-1).content.roles[1].title, '');
  await page.getByRole('checkbox', { name: 'Open for applications' }).nth(1).check();
  await publish.click(); await expect(titles.nth(1)).toBeFocused();
  assert.equal((await saves()).length, 1);
  await titles.nth(1).fill('Second Role');
  await page.getByRole('button', { name: 'Move Second Role up', exact: true }).click();
  await expect(titles.nth(0)).toHaveValue('Second Role');
  await page.getByRole('button', { name: 'Remove Marketing Intern', exact: true }).click();
  await expect(titles).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo removal', exact: true }).click();
  await expect(titles.nth(1)).toHaveValue('Marketing Intern'); await expect(titles.nth(1)).toBeFocused();
  await expect(page.getByRole('textbox', { name: /^Stipend \/ compensation/ }).nth(1)).toHaveValue('₹25,000 / month');
  console.log('PASS: closed new roles, incomplete private drafts, approval validation, reorder and undo without losing chip values');

  await open();
  await page.getByText('Page Copy', { exact: true }).click();
  await page.getByLabel('Page heading', { exact: true }).fill('');
  await page.getByText('Page Copy', { exact: true }).click();
  await publish.click(); await expect(page.getByLabel('Page heading', { exact: true })).toBeFocused();
  assert.equal((await saves()).length, 0);
  await open('draft=1'); await expect(deploy).toBeDisabled();
  await open();
  await page.getByText('General Applications Widget', { exact: true }).click();
  await page.getByLabel('Widget heading', { exact: true }).fill('Tell us your story');
  await page.getByLabel('Button label', { exact: true }).fill('Send introduction');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(frame.locator('.careers-interest h2')).toHaveText('Tell Us Your Story');
  // Keep the scaled iframe above the editor's fixed save bar before clicking
  // controls near its bottom. Frame-local hit checks cannot see parent overlays.
  await page.locator('iframe').evaluate(element => element.scrollIntoView({ block: 'center' }));
  await frame.locator('.careers-interest').getByRole('button', { name: 'Send introduction' }).click();
  const interestDialog = frame.getByRole('dialog', { name: 'Send Introduction', exact: true });
  await expect(interestDialog).toBeVisible();
  await expect(interestDialog.getByRole('button', { name: 'Send introduction' })).toHaveAttribute('aria-disabled', 'true');
  await interestDialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await draft.click();
  await expect(page.getByText('Simulated save failure. Your edits are still here.')).toBeVisible();
  assert.equal((await saves()).at(-1).content.interestTitle, 'Tell us your story');
  assert.equal((await saves()).at(-1).content.interestSubmitLabel, 'Send introduction');
  console.log('PASS: CMS-owned widget copy, preview and saved content');

  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await page.goto(`${origin}/?applications`);
    await expect(page.getByRole('heading', { name: 'Career Applications', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Asha Sample' })).toBeVisible();
    await expect(page.locator('time')).toHaveText('13 Nov 2026, 10:00 am IST');
    await expect(page.getByRole('link', { name: 'Next', exact: true })).toHaveAttribute('href', '/careers/applications?page=2');
    await expect(page.getByText(/<script>window.injected=true<\/script>/)).toBeVisible();
    assert.equal(await page.evaluate(() => window.injected), undefined);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(out, `applications-${width}.png`), fullPage: true });
  }
  await page.goto(`${origin}/?applications&empty`);
  await expect(page.getByRole('heading', { name: 'No Applications Yet' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Applications pages' })).toHaveCount(0);
  await page.goto(`${origin}/?applications&empty&page=2`);
  await expect(page.getByRole('link', { name: 'Previous', exact: true })).toHaveAttribute('href', '/careers/applications?page=1');
  console.log('PASS: applications list, mobile overflow, safely displayed notes, dates, pagination and empty states');
  assert.deepEqual(errors, []);
  console.log('PASS: collapsed-section validation focus and private-draft deployment guard');
  console.log('Careers editor screenshots: ' + out);
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await site.close();
}
