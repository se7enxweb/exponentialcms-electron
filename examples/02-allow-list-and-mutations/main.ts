// The allow-list: the page names operations, never documents; mutations must be marked at setup.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exposeExponential, type ExponentialOperation } from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  fallback: (request) =>
    request.query?.startsWith('mutation')
      ? { data: { hideContent: { status: 'DONE' } } }
      : { data: { node: { name: 'Home' } } },
});
const client = createClient({ url: 'https://www.example.com', fetch: site.fetch, retry: false });

const operations: Record<string, ExponentialOperation> = {
  home: { document: 'query { node(urlAlias: "/") { name } }' },
  hide: { document: 'mutation ($nodeId: Int!) { hideContent(nodeId: $nodeId) { status } }', mutation: true },
};

// a mutation document without mutation: true is refused when the handler is set up
assert.throws(
  () => exposeExponential({ ipcMain: fakeIpc().ipcMain, client, allowedOrigins: ['app://bundle'], operations: { hide: { document: operations['hide']?.document ?? '' } } }),
  /is a mutation: mark it with mutation: true/,
);
// an operation without a document too
assert.throws(() => exposeExponential({ ipcMain: fakeIpc().ipcMain, client, allowedOrigins: ['app://bundle'], operations: { empty: { document: '  ' } } }), /has no document/);

const ipc = fakeIpc();
exposeExponential({ ipcMain: ipc.ipcMain, client, allowedOrigins: ['app://bundle'], operations });
const bridge = exponentialBridge(ipc.rendererFor('app://bundle/index.html'));

assert.deepEqual(await bridge.run('home'), { node: { name: 'Home' } });
assert.deepEqual(await bridge.run('hide', { nodeId: 60 }), { hideContent: { status: 'DONE' } });
assert.equal(site.requests[1]?.method, 'POST');

// names not on the list, and documents passed as names, are refused without reaching the site
await assert.rejects(bridge.run('deleteEverything'), /^Error: unknown-operation: This operation is not allowed$/);
await assert.rejects(bridge.run('query { currentUser { login } }'), /unknown-operation/);
await assert.rejects(bridge.run('Home'), /unknown-operation/); // names are case-sensitive
assert.equal(site.requests.length, 2);
show('allow-list holds');
