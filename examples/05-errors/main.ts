// What a page learns when something fails: a code, a fixed message per kind, GraphQL codes; never a key or a stack.
import assert from 'node:assert/strict';
import { createClient, ExponentialHttpError, ExponentialNetworkError } from '@exponentialcms/client';
import {
  errorResult,
  exposeExponential,
  type ExponentialBridgeErrorCode,
  type ExponentialBridgeResult,
} from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';
import { fakeIpc } from '../_mock/electron.js';
import { mockSite, show } from '../_mock/site.js';

// errorResult on its own
assert.deepEqual(errorResult(new ExponentialHttpError(502, '<html>internal proxy 10.0.0.7</html>')), {
  ok: false,
  error: { code: 'request-failed', message: 'The site answered with an error', kind: 'http', status: 502 },
});
const offline = errorResult(new ExponentialNetworkError(new Error('connect ECONNREFUSED 10.0.0.7:443')));
assert.deepEqual(offline, { ok: false, error: { code: 'request-failed', message: 'The site cannot be reached', kind: 'network' } });
assert.deepEqual(errorResult('not even an Error'), { ok: false, error: { code: 'request-failed', message: 'The request failed' } });

const site = mockSite({
  operations: {
    Article: () => ({ data: { node: null }, errors: [{ message: 'Refused for Bearer abc.def and expk_12_secret', extensions: { code: 'FORBIDDEN' } }] }),
    Down: () => ({ status: 503, text: 'upstream app-03 is down' }),
  },
});
const ipc = fakeIpc();
exposeExponential({
  ipcMain: ipc.ipcMain,
  client: createClient({ url: 'https://www.example.com', fetch: site.fetch, retry: false }),
  allowedOrigins: ['app://bundle'],
  operations: {
    article: { document: 'query Article { node(id: 1) { name } }' },
    down: { document: 'query Down { siteaccess { name } }' },
  },
});

// the raw answer on the channel: plain data, credentials removed from the server's message
const raw = (await ipc.rendererFor('app://bundle/').invoke('exponential', { name: 'article' })) as ExponentialBridgeResult;
assert.equal(raw.ok, false);
if (!raw.ok) {
  show(raw.error);
  assert.equal(raw.error.kind, 'graphql');
  assert.deepEqual(raw.error.codes, ['FORBIDDEN']);
  assert.equal(raw.error.message, 'Refused for Bearer [redacted] and expk_[redacted]');
  const code: ExponentialBridgeErrorCode = raw.error.code;
  assert.equal(code, 'request-failed');
}

// what the page sees through the bridge: an Error whose message starts with the code
const bridge = exponentialBridge(ipc.rendererFor('app://bundle/'));
await assert.rejects(bridge.run('down'), (error: Error) => {
  assert.equal(error.message, 'request-failed: The site answered with an error'); // not "upstream app-03 is down"
  return true;
});
