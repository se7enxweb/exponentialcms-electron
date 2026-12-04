// The whole flow without launching Electron: the client in the "main process", the bridge in the "preload", a call
// from the "page", and the answer back.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exposeExponential } from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

const site = mockSite({
  fallback: (request) => ({ data: { node: { name: `Article ${String(request.variables?.['id'])}` } } }),
});

// main process: the client (and any key) stays here
const ipc = fakeIpc();
const client = createClient({ url: 'https://www.example.com', siteaccess: 'site', fetch: site.fetch });
exposeExponential({
  ipcMain: ipc.ipcMain,
  client,
  allowedOrigins: ['app://bundle'],
  operations: { article: { document: 'query ($id: Int) { node(id: $id) { name } }' } },
});

// preload: what contextBridge.exposeInMainWorld('exponential', ...) would hand the page
const bridge = exponentialBridge(ipc.rendererFor('app://bundle/index.html'));

// page
const data = await bridge.run<{ node: { name: string } | null }>('article', { id: 42 });
show(data.node?.name);
assert.equal(data.node?.name, 'Article 42');
assert.equal(site.requests.length, 1);
assert.deepEqual(site.requests[0]?.variables, { id: 42 });
