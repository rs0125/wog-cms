import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loader } from './helpers/agent-cms.mjs';
const require = createRequire(import.meta.url);
const { JSDOM } = createRequire(path.resolve(import.meta.dirname, '../../wareongo-website/package.json'))('jsdom');
const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Event', 'MouseEvent']) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const Import = loader()('components/AdCopyImport.tsx').default;
const original = JSON.parse(fs.readFileSync(new URL('../content/micromarket-ad-pages/peenya.json', import.meta.url), 'utf8'));
const root = createRoot(document.getElementById('root'));
const buttons = () => [...document.querySelectorAll('button')];
const button = name => buttons().find(el => el.textContent === name);
const click = el => act(async () => { el.click(); });
const checkbox = name => [...document.querySelectorAll('label')].find(el => el.textContent === 'Replace ' + name)?.querySelector('input');
let current, disabled, count;
const render = () => root.render(React.createElement(Import, { content: current, disabled, onChange: next => { current = next; count++; render(); } }));
async function mount() { await act(async () => { root.render(null); }); current = structuredClone(original); disabled = false; count = 0; await act(async () => render()); }
async function upload(value) {
  await act(async () => {
    const input = document.querySelector('input[type="file"]');
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    Object.defineProperty(input, 'files', { configurable: true, value: [{ size: new TextEncoder().encode(text).length, text: async () => text }] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

test('real import component: explicit selection, live comparison, apply, pending controls and undo', async () => {
  await mount(); const candidate = structuredClone(current); candidate.copy.heroHeading = 'Imported heading'; candidate.copy.introText = 'Imported intro';
  await upload(candidate);
  assert.equal(button('Apply selected changes').disabled, true);
  await click(checkbox('Main heading')); await click(checkbox('Intro text (optional)'));
  // A manual editor change invalidates the old replacement selection.
  await act(async () => { current = { ...current, copy: { ...current.copy, heroHeading: 'Manual heading' } }; render(); });
  assert.equal(checkbox('Main heading').checked, false);
  await click(button('Apply selected changes'));
  assert.equal(current.copy.heroHeading, 'Manual heading'); assert.equal(current.copy.introText, 'Imported intro'); assert.equal(count, 1);
  await act(async () => { current = { ...current, copy: { ...current.copy, heroHeading: 'Later edit' } }; disabled = true; render(); });
  for (const name of ['Upload JSON', 'Paste JSON', 'Undo last import']) assert.equal(button(name).disabled, true);
  await act(async () => { disabled = false; render(); }); await click(button('Undo last import'));
  assert.equal(current.copy.heroHeading, 'Later edit'); assert.equal(current.copy.introText, undefined);
});

test('real import component: invalid uploads retain edits and never offer Apply', async () => {
  await mount();
  for (const raw of ['', '   ', '{bad', ' '.repeat(64001), { ...original, name: 'Other page' }]) {
    await upload(raw);
    assert.ok(document.querySelector('[role="alert"]'));
    assert.equal(button('Apply selected changes'), undefined);
    assert.deepEqual(current, original); assert.equal(count, 0);
  }
});

test('real import component: cancelled asynchronous reads cannot revive stale JSON', async () => {
  await mount(); let resolveOld;
  await act(async () => {
    const input = document.querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ size: 20, text: () => new Promise(resolve => { resolveOld = resolve; }) }] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert.equal(button('Upload JSON').disabled, true);
  await click(button('Cancel import'));
  const newer = structuredClone(original); newer.copy.introText = 'Newest intro';
  await upload(newer);
  await act(async () => resolveOld(JSON.stringify({ ...original, copy: { ...original.copy, introText: 'Old intro' } })));
  await click(checkbox('Intro text (optional)')); await click(button('Apply selected changes'));
  assert.equal(current.copy.introText, 'Newest intro');
  await act(async () => root.render(null)); dom.window.close();
});
