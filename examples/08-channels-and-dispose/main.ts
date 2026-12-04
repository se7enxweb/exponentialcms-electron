// The channel name, removing the handler, and exposing a new client after the key changed.
import assert from 'node:assert/strict';
import { apiKey, createClient } from '@exponentialcms/client';
import { DEFAULT_CHANNEL, exposeExponential, type ExposeExponentialOptions } from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  fallback: (request) => ({ data: { currentUser: { signedInBy: request.headers.get('Authorization') ? 'apikey' : 'anonymous' } } }),
});
const ipc = fakeIpc();
const base: Omit<ExposeExponentialOptions, 'client'> = {
  ipcMain: ipc.ipcMain,
  allowedOrigins: ['app://bundle'],
  operations: { me: { document: 'query { currentUser { signedInBy } }' } },
};

assert.equal(DEFAULT_CHANNEL, 'exponential');
let dispose = exposeExponential({ ...base, client: createClient({ url: 'https://www.example.com', fetch: site.fetch }) });
assert.deepEqual(ipc.channels(), [DEFAULT_CHANNEL]);
const page = exponentialBridge(ipc.rendererFor('app://bundle/'));
assert.deepEqual(await page.run('me'), { currentUser: { signedInBy: 'anonymous' } });

// a second handler on the same channel is an error in Electron: dispose first
assert.throws(() => exposeExponential({ ...base, client: createClient({ url: 'https://www.example.com', fetch: site.fetch }) }), /second handler/);

// the user entered a key: a new client, exposed again
dispose();
assert.deepEqual(ipc.channels(), []);
dispose = exposeExponential({ ...base, client: createClient({ url: 'https://www.example.com', fetch: site.fetch, auth: apiKey('expk_7_abc') }) });
assert.deepEqual(await page.run('me'), { currentUser: { signedInBy: 'apikey' } });
dispose();

// two sites in one app: one channel each, the same name on both sides
exposeExponential({ ...base, channel: 'exponential-shop', client: createClient({ url: 'https://shop.example.com', fetch: site.fetch }) });
const shop = exponentialBridge(ipc.rendererFor('app://bundle/'), 'exponential-shop');
assert.deepEqual(await shop.run('me'), { currentUser: { signedInBy: 'anonymous' } });
await assert.rejects(page.run('me'), /No handler registered for 'exponential'/);
show(ipc.channels());
