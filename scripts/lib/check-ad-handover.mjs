import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';

export async function prepare({ root, ad, localAds }) {
  const url = process.env.CMS_TEST_DATABASE_URL;
  assert.ok(url, 'Set CMS_TEST_DATABASE_URL to a disposable local database.');
  const target = new URL(url);
  assert.ok(['localhost', '127.0.0.1'].includes(target.hostname));
  assert.equal(target.username, 'cms_test');
  assert.equal(target.pathname, '/cms_micromarket_ad_test');
  const { PrismaClient } = createRequire(path.join(root, 'wareongo-cms/package.json'))('@prisma/client');
  const db = new PrismaClient({ datasources: { db: { url } } });
  // This explicitly guarded database belongs to the test. Never read a production .env.
  await db.$executeRawUnsafe('DROP TABLE IF EXISTS "AdPage", "MicromarketAdPage"');
  for (const file of ['20260926_ad_pages.sql', '20261014_micromarket_ad_pages.sql', '20261014_area_ad_pages.sql', '20261022_hyderabad_sheds_ad_pages.sql']) {
    execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'execute', '--file', 'scripts/sql/' + file, '--url', url], { cwd: path.join(root, 'WareOnGo-Website-Backend'), stdio: 'pipe' });
  }
  await db.adPage.update({ where: { slug: 'bangalore' }, data: { draftContent: ad, publishedContent: ad, deployedContent: ad } });
  for (const page of Object.values(localAds)) await db.micromarketAdPage.update({ where: { citySlug_slug: { citySlug: page.citySlug, slug: page.slug } }, data: { draftContent: page, publishedContent: page, deployedContent: page } });
  // Exercise the actual public controller and validation with local Prisma reads.
  const { default: backendDb } = await import(path.join(root, 'WareOnGo-Website-Backend/models/prismaClient.js'));
  backendDb.adPage.findMany = args => db.adPage.findMany(args);
  backendDb.micromarketAdPage.findMany = args => db.micromarketAdPage.findMany(args);
  const controller = await import(path.join(root, 'WareOnGo-Website-Backend/controllers/adPageController.js'));
  return { url, db, ad, localAds, close: () => db.$disconnect(), async serve(request, response, pathname) {
    const handler = pathname === '/ad-pages' ? controller.getAdPages : pathname === '/ad-pages/micromarkets' ? controller.getMicromarketAdPages : null;
    if (!handler) return false;
    await handler(request, { set: (key, value) => response.setHeader(key, value), status(code) { response.statusCode = code; return this; }, json(body) { response.end(JSON.stringify(body)); } });
    return true;
  } };
}

export async function check({ root, work, cmsOrigin, siteOrigin, site, apiOrigin, fixture, rows, refreshInventory, rebuild }) {
  const { chromium, expect } = createRequire(path.join(root, 'wareongo-evals/package.json'))('@playwright/test');
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const paths = [
    ['/bangalore', 134, 'bangalore'], ['/bangalore/peenya', 25, 'peenya'],
    ['/bangalore/nelamangala', 12, 'nelamangala'], ['/bangalore/hoskote', 25, 'hoskote'],
    ['/bangalore/electronic-city-jigani-bommasandra', 24, 'electronic-city-jigani-bommasandra'],
    ['/bangalore/sheds', 24, 'sheds'], ['/hosur', 12, 'hosur'],
  ];
  const results = [], errors = [], externalWrites = [];
  const screenshotDir = path.join(work, 'screenshots');
  await fs.mkdir(screenshotDir, { recursive: true });
  async function context(options) {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', ...options });
    ctx.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue();
      if (!['GET', 'HEAD'].includes(route.request().method())) externalWrites.push(route.request().url());
      // Keep fixtures offline and prevent analytics or leads reaching external services.
      return route.abort();
    });
    return ctx;
  }
  const checkCount = async (page, count) => {
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', new RegExp(`\\b${count} (?:live )?(?:warehouses|industrial sheds)`));
    await expect(page.locator('.bangalore-landing__hero-summary')).toContainText(String(count));
    await expect(page.locator('.bangalore-landing__available-footer')).toContainText(String(count));
  };
  try {
    for (const width of [320, 390, 1440]) {
      const ctx = await context({ viewport: { width, height: width < 768 ? 740 : 1000 } });
      const page = await ctx.newPage();
      for (const [url, count, slug] of paths) {
        await page.goto(siteOrigin + url);
        await expect(page.locator('h1')).toBeVisible();
        await checkCount(page, count);
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://wareongo.com' + url);
        await expect(page.locator('.ad-contact-bar')).toHaveCount(0);
        await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3));
        if (width < 768) {
          await expect(page.getByRole('navigation', { name: 'Contact WareOnGo' })).toBeVisible();
          await expect(page.locator('.ad-contact-bar__call')).toHaveAttribute('href', 'tel:+917400184225');
          await expect(page.locator('.ad-contact-bar__whatsapp')).toHaveAttribute('href', /^https:\/\/wa.me\/919180327074\?text=/);
          await expect(page.locator('.bangalore-landing > .whatsapp-button')).toBeHidden();
          await page.screenshot({ path: path.join(screenshotDir, `${slug}-${width}-bar.png`) });
          await page.locator('.bangalore-landing__enquiry button[type="submit"]').scrollIntoViewIfNeeded();
          const overlap = await page.evaluate(() => {
            const bar = document.querySelector('.ad-contact-bar')?.getBoundingClientRect();
            const submit = document.querySelector('.bangalore-landing__enquiry button[type="submit"]').getBoundingClientRect();
            return !!bar && submit.bottom > bar.top && submit.top < bar.bottom;
          });
          assert.equal(overlap, false, `${url}: submit must not be covered`);
        } else await expect(page.locator('.ad-contact-bar')).toHaveCount(0);
        await page.locator('.ad-footer').scrollIntoViewIfNeeded();
        await expect(page.locator('.ad-footer').getByRole('heading', { name: 'Contact Us' })).toBeVisible();
        await expect(page.locator('.ad-footer a[href="tel:+917400184225"]')).toBeVisible();
        await expect(page.locator('.ad-footer a[href="mailto:sales@wareongo.com"]')).toBeVisible();
        for (const href of ['/privacy-policy', '/terms-of-service', '/login']) await expect(page.locator(`.ad-footer a[href="${href}"]`)).toBeVisible();
        await expect(page.locator('.ad-contact-bar')).toHaveCount(0);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `${url}: horizontal overflow at ${width}`);
        await page.screenshot({ path: path.join(screenshotDir, `${slug}-${width}-footer.png`) });
        results.push(`${url} at ${width}px: count, metadata, contact links and unobstructed controls`);
      }
      await page.goto(siteOrigin + '/blogs');
      await expect(page.locator('.ad-contact-bar, .ad-footer')).toHaveCount(0);
      await ctx.close();
    }
    const ctx = await context({ viewport: { width: 1440, height: 1000 } });
    const page = await ctx.newPage();
    // Inventory changes after the static build; a focus refresh must update all count surfaces together.
    for (const [url, count, slug] of paths) {
      await page.goto(siteOrigin + url);
      await checkCount(page, count);
      const added = { ...rows[0], id: 90000, city: slug === 'hosur' ? 'Hosur' : 'Bengaluru', micromarket: slug === 'electronic-city-jigani-bommasandra' ? ['Jigani'] : [slug === 'bangalore' || slug === 'sheds' ? 'Peenya' : slug], warehouseType: 'Shed' };
      rows.push(added);
      await refreshInventory();
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await checkCount(page, count + 1);
      await expect(page.locator('a[href*="90000"]')).toHaveCount(0);
      rows.pop();
      await refreshInventory();
      results.push(`${url}: live inventory increment updates meta, hero and body`);
    }
    // Local form interception validates payload and success without creating an actual lead.
    await page.goto(siteOrigin + '/bangalore');
    await page.waitForFunction(() => {
      const input = document.querySelector('#bangalore-name');
      return input && Object.keys(input).some(key => key.startsWith('__reactProps$'));
    });
    let lead;
    await page.route('**/enquiries', async route => { lead = route.request().postDataJSON(); await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"id":999}' }); });
    for (const [name, value] of [['name', 'E2E Tester'], ['companyName', 'Local Test Company'], ['phone', '9876543210'], ['email', 'ad-test@example.test']]) await page.locator(`.bangalore-landing__enquiry input[name="${name}"]`).fill(value);
    await page.locator('.bangalore-landing__enquiry button[type="submit"]').click();
    await expect.poll(() => lead?.companyName).toBe('Local Test Company');
    results.push('Bangalore lead form: company and contact payload submitted to intercepted local endpoint');
    const payload = Buffer.from(JSON.stringify({ e: 'reviewer@example.test', n: 'Ad Reviewer' })).toString('base64url');
    const signature = createHmac('sha256', 'isolated-preview-test-secret-over-32-characters').update(payload).digest('base64url');
    await ctx.addCookies([{ name: 'cms_session', value: `${payload}.${signature}`, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    await page.goto(cmsOrigin + '/ad-pages');
    for (const [url] of paths) await expect(page.locator('main article').filter({ hasText: `${url} · Google Ads landing page` })).toHaveCount(1);
    for (const [url, , slug] of paths) {
      const city = slug === 'bangalore';
      const citySlug = slug === 'hosur' ? 'hosur' : 'bengaluru';
      const read = () => city ? fixture.db.adPage.findUniqueOrThrow({ where: { slug } }) : fixture.db.micromarketAdPage.findUniqueOrThrow({ where: { citySlug_slug: { citySlug, slug } } });
      const before = await read();
      await page.goto(cmsOrigin + (city ? '/ad-pages/bangalore' : `/ad-pages/micromarkets/${citySlug}/${slug}`));
      await page.waitForFunction(() => {
        const input = document.querySelector('#copy-heroHeading');
        return input && Object.keys(input).some(key => key.startsWith('__reactProps$'));
      });
      await page.locator('#copy-heroHeading').fill(`Reviewed ${slug} spaces`);
      await page.locator('#copy-introText').fill(`Local introduction for ${slug}.`);
      if (city) await page.locator('#ad-section-faqs > summary').click();
      await page.locator('#faq-0-a').fill(`Reviewed answer for ${slug}.`);
      await page.getByRole('button', { name: 'Save draft', exact: true }).click();
      await page.waitForURL(/saved=draft/);
      const draft = await read();
      assert.deepEqual(draft.publishedContent, before.publishedContent, `${url}: draft stays private`);
      assert.equal(draft.draftContent.copy.introText, `Local introduction for ${slug}.`);
      await page.getByRole('button', { name: 'Save for next build', exact: true }).click();
      await page.waitForURL(/saved=publish/);
      const published = await read();
      assert.equal(published.publishedContent.copy.introText, `Local introduction for ${slug}.`);
      assert.equal(published.publishedContent.faqs[0].a, `Reviewed answer for ${slug}.`);
      results.push(`${url}: real CMS heading, intro and FAQ draft/publish with PostgreSQL`);
    }
    await rebuild();
    for (const [url, , slug] of paths) {
      await page.goto(siteOrigin + url);
      await expect(page.locator('h1')).toContainText(new RegExp(`Reviewed ${slug} spaces`, 'i'));
      await expect(page.locator('.bangalore-landing__hero-intro')).toHaveText(`Local introduction for ${slug}.`);
      await expect(page.locator('body')).toContainText(`Reviewed answer for ${slug}.`);
      const html = await fs.readFile(path.join(site, 'dist', url.slice(1), 'index.html'), 'utf8');
      assert.ok(html.includes(`Local introduction for ${slug}.`), 'intro must exist before JavaScript');
      results.push(`${url}: approved copy reaches generated and hydrated production page`);
    }
    await ctx.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(externalWrites, []);
    await fs.writeFile(path.join(work, 'ad-handover-results.json'), JSON.stringify({ passed: results.length, results, errors, externalWrites }, null, 2));
    console.log(`Ad handover E2E: ${results.length} checks passed. Evidence: ${work}`);
  } catch (error) {
    await fs.writeFile(path.join(work, 'ad-handover-results.json'), JSON.stringify({ passed: results.length, results, errors, failure: error.stack }, null, 2));
    throw error;
  } finally { await browser.close(); }
}
