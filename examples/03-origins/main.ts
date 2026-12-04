// Which pages may ask: the origin of the sending frame, checked on every request.
import assert from 'node:assert/strict';
import { createClient } from '@exponentialcms/client';
import { exposeExponential, originOf } from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

// originOf: scheme://host[:port] for every scheme, file:// for files, null where there is no origin
assert.equal(originOf('app://Bundle/index.html'), 'app://bundle');
assert.equal(originOf('http://localhost:5173/#/news'), 'http://localhost:5173');
assert.equal(originOf('https://app.example.com:443/'), 'https://app.example.com');
assert.equal(originOf('file:///home/me/app/index.html'), 'file://');
assert.equal(originOf('about:blank'), null);
assert.equal(originOf('data:text/html,<p>x</p>'), null);
assert.equal(originOf('not a url'), null);

const site = mockSite({ fallback: () => ({ data: { ok: true } }) });
const client = createClient({ url: 'https://www.example.com', fetch: site.fetch });
const operations = { ping: { document: 'query { siteaccess { name } }' } };

// entries must be written exactly as origins
for (const wrong of ['app://bundle/', 'APP://bundle', 'https://app.example.com/index.html', 'file:///home/me/app', 'nonsense']) {
  assert.throws(() => exposeExponential({ ipcMain: fakeIpc().ipcMain, client, operations, allowedOrigins: [wrong] }), TypeError, wrong);
}
assert.throws(() => exposeExponential({ ipcMain: fakeIpc().ipcMain, client, operations, allowedOrigins: [] }), /allowedOrigins is empty/);

const ipc = fakeIpc();
exposeExponential({ ipcMain: ipc.ipcMain, client, operations, allowedOrigins: ['app://bundle', 'http://localhost:5173'] });

assert.deepEqual(await exponentialBridge(ipc.rendererFor('app://bundle/settings.html')).run('ping'), { ok: true });
assert.deepEqual(await exponentialBridge(ipc.rendererFor('http://localhost:5173/')).run('ping'), { ok: true });

// a window that navigated away, an iframe of another site, about:blank, a frame that is gone: refused
for (const frame of ['https://evil.example/', 'http://localhost:5174/', 'about:blank', null]) {
  await assert.rejects(exponentialBridge(ipc.rendererFor(frame)).run('ping'), /^Error: forbidden-origin: /);
}
assert.equal(site.requests.length, 2);
show('origins checked');
