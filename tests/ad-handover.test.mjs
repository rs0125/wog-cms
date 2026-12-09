import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseAdPage } from '../lib/ad-page-content.mjs';
import { parseMicromarketAdPage } from '../lib/micromarket-ad-content.mjs';

for (const slug of ['bangalore', 'peenya', 'nelamangala', 'hoskote', 'electronic-city-jigani-bommasandra', 'sheds', 'hosur']) {
  test(`${slug}: optional intro round trip preserves existing copy and supports publishing`, () => {
    const city = slug === 'bangalore';
    const seed = JSON.parse(fs.readFileSync(new URL(`../content/${city ? 'ad-pages' : 'micromarket-ad-pages'}/${slug}.json`, import.meta.url)));
    const parse = city ? parseAdPage : parseMicromarketAdPage;
    const original = structuredClone(seed);
    assert.deepEqual(parse(seed), seed);
    seed.copy.introText = 'Find a space among {listings} current listings.';
    assert.equal(parse(seed).copy.introText, seed.copy.introText);
    seed.copy.introText = '';
    assert.equal(parse(seed).copy.introText, '');
    seed.copy.introText = { invalid: true };
    assert.throws(() => parse(seed), /introText/);
    delete seed.copy.introText;
    assert.deepEqual(seed, original);
  });
}
