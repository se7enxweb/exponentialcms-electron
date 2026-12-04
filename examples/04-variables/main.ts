// Variables must be plain JSON within limits; anything else is refused before the site is asked.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { assertPlainJson, exposeExponential } from '@exponentialcms/electron/main';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

// assertPlainJson on its own
assertPlainJson({ id: 42, flags: [true, false], nested: { a: null, b: 'x' } });
const refused: [unknown, RegExp][] = [
  [{ when: new Date() }, /not a plain object/],
  [{ tags: new Map() }, /not a plain object/],
  [{ count: Number.NaN }, /not finite/],
  [{ big: 10n }, /type bigint/],
  [{ fn: () => 1 }, /type function/],
  [JSON.parse('{"__proto__": {"admin": true}}'), /the key __proto__/],
  [{ [Symbol('s')]: 1 }, /symbol key/],
  [Object.defineProperty({}, 'id', { get: () => 1, enumerable: true }), /accessor at id/],
  [{ deep: { deeper: { deepest: 1 } } }, /nested deeper than 2/],
];
for (const [value, message] of refused) {
  assert.throws(() => assertPlainJson(value, { maxDepth: 2 }), message);
}
assert.throws(() => assertPlainJson({ text: 'x'.repeat(2000) }, { maxBytes: 1024 }), /bytes, more than 1024/);

// through the handler: a request with bad variables never reaches the site
const site = mockSite({ fallback: () => ({ data: { ok: true } }) });
const ipc = fakeIpc();
exposeExponential({
  ipcMain: ipc.ipcMain,
  client: createClient({ url: 'https://www.example.com', fetch: site.fetch }),
  allowedOrigins: ['app://bundle'],
  operations: { search: { document: 'query ($text: String) { search(text: $text) { totalCount } }' } },
  maxVariablesBytes: 256,
  maxDepth: 4,
});
// the raw channel, as a compromised page could call it (without the bridge's checks)
const raw = ipc.rendererFor('app://bundle/index.html');
assert.deepEqual(await raw.invoke('exponential', { name: 'search', variables: { text: 'mobility' } }), { ok: true, data: { ok: true } });
assert.deepEqual(await raw.invoke('exponential', { name: 'search', variables: ['x'] }), { ok: false, error: { code: 'invalid-variables', message: 'The variables are not an object' } });
const tooBig = (await raw.invoke('exponential', { name: 'search', variables: { text: 'x'.repeat(500) } })) as { ok: false; error: { code: string; message: string } };
assert.equal(tooBig.error.code, 'invalid-variables');
show(tooBig.error.message);
assert.equal(await raw.invoke('exponential', 'search').then((r) => (r as { error: { code: string } }).error.code), 'unknown-operation');
assert.equal(site.requests.length, 1);
