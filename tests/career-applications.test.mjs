import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(fs.readFileSync(new URL('../lib/career-applications.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness({ denied = false, count = 0 } = {}) {
  const calls = []; const exports = {};
  vm.runInNewContext(source, { exports, require(id) {
    if (id === 'server-only') return {};
    if (id === '@/lib/auth') return { requireUser: async () => { calls.push('auth'); if (denied) throw new Error('unauthenticated'); } };
    if (id === '@/lib/prisma') return { prisma: { careerApplication: { findMany: async query => {
      calls.push(JSON.parse(JSON.stringify(query))); return Array.from({ length: count }, (_, id) => ({ id }));
    } } } };
    throw new Error(`Unexpected import: ${id}`);
  } });
  return { list: exports.listCareerApplications, calls };
}
test('applications cannot be read without authentication', async () => {
  const h = harness({ denied: true }); await assert.rejects(h.list(), /unauthenticated/); assert.deepEqual(h.calls, ['auth']);
});
test('private application reads use stable ordering, explicit fields and bounded pagination', async () => {
  const h = harness({ count: 26 }); const page = await h.list('2');
  assert.equal(page.page, 2); assert.equal(page.applications.length, 25); assert.equal(page.hasNext, true);
  assert.deepEqual(h.calls, ['auth', { select: { id: true, name: true, email: true, phoneNumber: true, note: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: 25, take: 26 }]);
  for (const input of [undefined, '0', '-1', 'NaN', '1.5', '1e3', '99999999999']) {
    const h = harness(); const result = await h.list(input); assert.equal(result.page, 1); assert.equal(result.hasNext, false); assert.equal(h.calls[1].skip, 0);
  }
  const capped = harness(); assert.equal((await capped.list('99999')).page, 10000); assert.equal(capped.calls[1].skip, 249975);
});
