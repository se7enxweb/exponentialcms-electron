import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExponentialGraphQLError, ExponentialHttpError } from '@exponentialcms/client';
import {
  assertPlainJson,
  createKeyStore,
  errorResult,
  exponentialBridge,
  exposeExponential,
  originOf,
  type ExponentialBridgeResult,
  type IpcMainInvokeEventLike,
  type IpcMainLike,
  type SafeStorageLike,
} from '../src/index.js';

type Listener = (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown;

function fakeIpc(): IpcMainLike & { handlers: Map<string, Listener> } {
  const handlers = new Map<string, Listener>();
  return {
    handlers,
    handle: (channel, listener) => void handlers.set(channel, listener),
    removeHandler: (channel) => void handlers.delete(channel),
  };
}

function fakeClient(answer: (document: string, variables: Record<string, unknown> | undefined) => unknown) {
  const calls: { document: string; variables: Record<string, unknown> | undefined; options: unknown }[] = [];
  return {
    calls,
    async request<T>(document: string, variables?: Record<string, unknown>, options?: unknown): Promise<T> {
      calls.push({ document, variables, options });
      return answer(document, variables) as T;
    },
  };
}

const ARTICLE = 'query ($id: Int) { node(id: $id) { name } }';

async function call(ipc: ReturnType<typeof fakeIpc>, url: string | null, request: unknown, channel = 'exponential'): Promise<ExponentialBridgeResult> {
  const handler = ipc.handlers.get(channel);
  assert.ok(handler, `a handler on ${channel}`);
  return (await handler({ senderFrame: url === null ? null : { url } }, request)) as ExponentialBridgeResult;
}

test('originOf handles http(s), custom schemes and file explicitly', () => {
  assert.equal(originOf('https://App.example.com:8443/x?y'), 'https://app.example.com:8443');
  assert.equal(originOf('app://Bundle/index.html'), 'app://bundle');
  assert.equal(originOf('file:///home/u/app/index.html'), 'file://');
  assert.equal(originOf('about:blank'), null);
  assert.equal(originOf('data:text/html,<p>'), null);
  assert.equal(originOf('not a url'), null);
});

test('a named operation runs with its variables and returns plain data', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => ({ node: { name: 'About' } }));
  const dispose = exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { article: { document: ARTICLE } } });
  const result = await call(ipc, 'app://bundle/index.html', { name: 'article', variables: { id: 42 } });
  assert.deepEqual(result, { ok: true, data: { node: { name: 'About' } } });
  assert.equal(client.calls[0]?.document, ARTICLE);
  assert.deepEqual(client.calls[0]?.variables, { id: 42 });
  assert.deepEqual(client.calls[0]?.options, { mutation: false });
  dispose();
  assert.equal(ipc.handlers.size, 0, 'dispose removes the handler');
});

test('origins are checked: other hosts, missing frames and file pages without file:// are refused', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => ({}));
  exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['https://app.example.com'], operations: { article: { document: ARTICLE } }, channel: 'cms' });
  for (const url of ['https://evil.example.com/', 'http://app.example.com/', 'file:///tmp/x.html', 'app://bundle/', 'about:blank', null]) {
    const result = await call(ipc, url, { name: 'article' }, 'cms');
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.error.code, 'forbidden-origin', String(url));
  }
  assert.equal(client.calls.length, 0);
  const files = fakeIpc();
  exposeExponential({ ipcMain: files, client, allowedOrigins: ['file://'], operations: { article: { document: ARTICLE } } });
  assert.equal((await call(files, 'file:///opt/app/index.html', { name: 'article' })).ok, true);
});

test('only operations of the allow-list run; a renderer cannot send a document', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => ({}));
  exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { article: { document: ARTICLE } } });
  for (const request of [{ name: 'toString' }, { name: '__proto__' }, { name: 'other' }, { document: '{ users { email } }' }, 'article', null, { name: 42 }]) {
    const result = await call(ipc, 'app://bundle/', request);
    assert.equal(!result.ok && result.error.code, 'unknown-operation', JSON.stringify(request));
  }
  assert.equal(client.calls.length, 0);
});

test('variables must be plain JSON of a bounded size', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => ({}));
  exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { article: { document: ARTICLE } }, maxVariablesBytes: 100, maxDepth: 3 });
  const proto = JSON.parse('{"__proto__": {"polluted": true}}') as unknown;
  const bad: unknown[] = [[1], 'x', { f: () => 1 }, { d: new Date() }, { m: new Map() }, proto, { big: 'x'.repeat(200) }, { a: { b: { c: { d: 1 } } } }, { n: Number.NaN }, Object.create({ inherited: 1 }) as unknown];
  for (const variables of bad) {
    const result = await call(ipc, 'app://bundle/', { name: 'article', variables });
    assert.equal(!result.ok && result.error.code, 'invalid-variables');
  }
  assert.equal(client.calls.length, 0);
  assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
  assert.equal((await call(ipc, 'app://bundle/', { name: 'article', variables: Object.assign(Object.create(null) as object, { id: 1 }) })).ok, true);
});

test('assertPlainJson accepts JSON and refuses the rest', () => {
  assert.doesNotThrow(() => assertPlainJson({ a: [1, 'b', null, true, { c: 2.5 }] }));
  assert.throws(() => assertPlainJson({ s: Symbol('x') }), TypeError);
  assert.throws(() => assertPlainJson({ u: undefined }), TypeError);
  assert.throws(() => assertPlainJson(Object.defineProperty({}, 'g', { get: () => 1, enumerable: true })), TypeError);
  assert.throws(() => assertPlainJson({ big: 1n }), TypeError);
});

test('a mutation must be declared, and runs as a mutation', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => ({ ok: true }));
  const mutation = 'mutation ($id: Int!) { hide(id: $id) { id } }';
  assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { hide: { document: mutation } } }), /mutation: true/);
  assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: [], operations: {} }), /empty/);
  assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['nonsense'], operations: {} }), /not an origin/);
  assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://b'], operations: { x: { document: ' ' } } }), /no document/);
  exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { hide: { document: mutation, mutation: true } } });
  await call(ipc, 'app://bundle/', { name: 'hide', variables: { id: 1 } });
  assert.deepEqual(client.calls[0]?.options, { mutation: true });
});

test('errors come back as plain objects without stacks or credentials', async () => {
  const ipc = fakeIpc();
  const client = fakeClient(() => {
    throw new ExponentialGraphQLError([{ message: 'Denied for Bearer expk_1_secret', extensions: { code: 'FORBIDDEN' } }], null, { status: 200 });
  });
  exposeExponential({ ipcMain: ipc, client, allowedOrigins: ['app://bundle'], operations: { article: { document: ARTICLE } } });
  const result = await call(ipc, 'app://bundle/', { name: 'article' });
  assert.equal(result.ok, false);
  const text = JSON.stringify(result);
  assert.doesNotMatch(text, /secret|stack|at Object/);
  assert.deepEqual(!result.ok && result.error.codes, ['FORBIDDEN']);
  assert.equal(!result.ok && result.error.kind, 'graphql');
  const http = errorResult(new ExponentialHttpError(502, 'body'));
  assert.deepEqual(http, { ok: false, error: { code: 'request-failed', message: 'HTTP 502', kind: 'http', status: 502 } });
  assert.deepEqual(errorResult('weird'), { ok: false, error: { code: 'request-failed', message: 'The request failed' } });
});

test('the preload bridge sends name and variables and unwraps the answer', async () => {
  const sent: unknown[] = [];
  const answers: unknown[] = [{ ok: true, data: { node: { name: 'A' } } }, { ok: false, error: { code: 'unknown-operation', message: 'This operation is not allowed' } }, undefined];
  const bridge = exponentialBridge({ invoke: async (channel, ...args) => (sent.push([channel, ...args]), answers.shift()) }, 'cms');
  assert.deepEqual(await bridge.run('article', { id: 1 }), { node: { name: 'A' } });
  assert.deepEqual(sent[0], ['cms', { name: 'article', variables: { id: 1 } }]);
  await assert.rejects(bridge.run('x'), /^Error: unknown-operation: This operation is not allowed$/);
  await assert.rejects(bridge.run('x'), /request-failed/);
  await assert.rejects(bridge.run(''), TypeError);
});

function fakeSafeStorage(available: boolean): SafeStorageLike {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (text) => new TextEncoder().encode(`enc:${[...text].reverse().join('')}`),
    decryptString: (bytes) => [...new TextDecoder().decode(bytes).slice(4)].reverse().join(''),
  };
}

function fakeFs() {
  const files = new Map<string, { data: string; mode: number }>();
  const enoent = () => Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  return {
    files,
    readFile: async (path: string) => {
      const file = files.get(path);
      if (!file) throw enoent();
      return file.data;
    },
    writeFile: async (path: string, data: string, options: { mode: number }) => void files.set(path, { data, mode: options.mode }),
    chmod: async (path: string, mode: number) => {
      const file = files.get(path);
      if (file) file.mode = mode;
    },
    unlink: async (path: string) => {
      if (!files.delete(path)) throw enoent();
    },
  };
}

test('the key store encrypts with safeStorage, writes 0600 and reads the key back', async () => {
  const fs = fakeFs();
  const keys = createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: '/data/exponential.key' });
  assert.equal(await keys.get(), null);
  await keys.set('expk_1_secret');
  const file = fs.files.get('/data/exponential.key');
  assert.equal(file?.mode, 0o600);
  assert.doesNotMatch(file?.data ?? '', /expk_1_secret/);
  assert.equal(await keys.get(), 'expk_1_secret');
  await assert.rejects(keys.set('not-a-key'), TypeError);
  await keys.clear();
  await keys.clear();
  assert.equal(await keys.get(), null);
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(true), readFile: fs.readFile, writeFile: fs.writeFile, path: 'x' }).clear(), /unlink/);
});

test('without encryption the key store refuses unless allowPlaintext is set', async () => {
  const fs = fakeFs();
  const strict = createKeyStore({ safeStorage: fakeSafeStorage(false), ...fs, path: 'k' });
  await assert.rejects(strict.set('expk_1_x'), /encryption is not available/);
  assert.equal(fs.files.size, 0);
  const loose = createKeyStore({ safeStorage: fakeSafeStorage(false), ...fs, path: 'k', allowPlaintext: true });
  await loose.set('expk_1_x');
  assert.equal(await loose.get(), 'expk_1_x');
  await assert.rejects(strict.get(), /plain-text key/);
  fs.files.set('enc', { data: JSON.stringify({ v: 1, encrypted: true, data: 'AAAA' }), mode: 0o600 });
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(false), ...fs, path: 'enc' }).get(), /not available/);
  fs.files.set('bad', { data: 'garbage', mode: 0o600 });
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: 'bad' }).get(), /cannot be read/);
  const broken = createKeyStore({ safeStorage: fakeSafeStorage(true), readFile: async () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }, writeFile: fs.writeFile, path: 'p' });
  await assert.rejects(broken.get(), /EACCES/);
});

