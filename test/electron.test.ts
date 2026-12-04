import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExponentialGraphQLError, ExponentialHttpError } from '@exponentialcms/client';
import {
  assertPlainJson,
  createKeyStore,
  encryptionUsable,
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
  for (const origin of ['file:///home/u/app', 'file:', 'FILE://']) {
    assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: [origin], operations: {} }), /exactly "file:\/\/"/, origin);
  }
  for (const origin of ['https://App.example.com', 'https://app.example.com/', 'https://app.example.com/path', 'app://Bundle', 'https://app.example.com:443']) {
    assert.throws(() => exposeExponential({ ipcMain: ipc, client, allowedOrigins: [origin], operations: {} }), /not written as an origin; write /, origin);
  }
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
  assert.deepEqual(http, { ok: false, error: { code: 'request-failed', message: 'The site answered with an error', kind: 'http', status: 502 } });
  assert.deepEqual(errorResult('weird'), { ok: false, error: { code: 'request-failed', message: 'The request failed' } });
  // only GraphQL errors carry the server's message; network failures and plain errors get fixed text
  const network = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:443 via proxy user:pass@corp'), { kind: 'network' });
  assert.deepEqual(errorResult(network), { ok: false, error: { code: 'request-failed', message: 'The site cannot be reached', kind: 'network' } });
  assert.deepEqual(errorResult(new Error('internal detail')), { ok: false, error: { code: 'request-failed', message: 'The request failed' } });
  assert.equal(!errorResult(Object.assign(new Error('x'), { kind: 'new-kind' })).ok && (errorResult(Object.assign(new Error('x'), { kind: 'new-kind' })) as { error: { message: string } }).error.message, 'The request failed');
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

function fakeSafeStorage(available: boolean, backend?: string): SafeStorageLike {
  const storage: SafeStorageLike = {
    isEncryptionAvailable: () => available,
    encryptString: (text) => new TextEncoder().encode(`enc:${[...text].reverse().join('')}`),
    decryptString: (bytes) => [...new TextDecoder().decode(bytes).slice(4)].reverse().join(''),
  };
  if (backend !== undefined) storage.getSelectedStorageBackend = () => backend;
  return storage;
}

function fakeFs(umaskMode = 0o600) {
  const files = new Map<string, { data: string; mode: number }>();
  const log: string[] = [];
  const enoent = () => Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  return {
    files,
    log,
    readFile: async (path: string) => {
      const file = files.get(path);
      if (!file) throw enoent();
      return file.data;
    },
    writeFile: async (path: string, data: string, options: { mode: number; flag: 'wx' }) => {
      log.push(`write ${path} ${options.flag} ${options.mode.toString(8)}`);
      if (options.flag === 'wx' && files.has(path)) throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' });
      files.set(path, { data, mode: umaskMode });
    },
    rename: async (from: string, to: string) => {
      const file = files.get(from);
      if (!file) throw enoent();
      log.push(`rename ${from} ${to}`);
      files.delete(from);
      files.set(to, file);
    },
    stat: async (path: string) => {
      const file = files.get(path);
      if (!file) throw enoent();
      return { mode: 0o100000 | file.mode };
    },
    chmod: async (path: string, mode: number) => {
      const file = files.get(path);
      if (file) file.mode = mode;
    },
    unlink: async (path: string) => {
      log.push(`unlink ${path}`);
      if (!files.delete(path)) throw enoent();
    },
  };
}

test('the key store encrypts with safeStorage, writes a 0600 temporary file and renames it into place', async () => {
  const fs = fakeFs(0o644);
  const keys = createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: '/data/exponential.key', checkMode: true });
  assert.equal(await keys.get(), null);
  await keys.set('expk_1_secret');
  assert.match(fs.log[0] ?? '', /^write \/data\/exponential\.key\.[0-9a-f]{16}\.tmp wx 600$/);
  assert.match(fs.log[1] ?? '', /^rename \/data\/exponential\.key\.[0-9a-f]{16}\.tmp \/data\/exponential\.key$/);
  const file = fs.files.get('/data/exponential.key');
  assert.equal(file?.mode, 0o600, 'chmod fixed what the umask left');
  assert.equal(fs.files.size, 1, 'no temporary file is left');
  assert.doesNotMatch(file?.data ?? '', /expk_1_secret/);
  assert.equal(await keys.get(), 'expk_1_secret');
  await assert.rejects(keys.set('not-a-key'), TypeError);
  await keys.clear();
  await keys.clear();
  assert.equal(await keys.get(), null);
  const noUnlink = { readFile: fs.readFile, writeFile: fs.writeFile, rename: fs.rename, stat: fs.stat };
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(true), ...noUnlink, path: 'x' }).clear(), /unlink/);
});

test('the key store refuses files that are not 0600, and cleans up a failed write', async () => {
  const fs = fakeFs();
  const keys = createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: 'k', checkMode: true });
  await keys.set('expk_1_x');
  const stored = fs.files.get('k');
  assert.ok(stored);
  stored.mode = 0o644;
  await assert.rejects(keys.get(), /mode 0644, not 0600/);
  // without chmod the umask's 0644 stays: the write is refused and the temporary file removed
  const loose = fakeFs(0o644);
  const noChmod = { readFile: loose.readFile, writeFile: loose.writeFile, rename: loose.rename, stat: loose.stat, unlink: loose.unlink };
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(true), ...noChmod, path: 'k', checkMode: true }).set('expk_1_x'), /not 0600/);
  assert.equal(loose.files.size, 0);
  assert.ok(loose.log.some((l) => l.startsWith('unlink k.')));
  // checkMode false (Windows): no mode checks
  stored.mode = 0o666;
  assert.equal(await createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: 'k', checkMode: false }).get(), 'expk_1_x');
});

test('without real encryption the key store refuses unless allowPlaintext is set', async () => {
  for (const storage of [fakeSafeStorage(false), fakeSafeStorage(true, 'basic_text'), fakeSafeStorage(true, 'unknown')]) {
    const fs = fakeFs();
    await assert.rejects(createKeyStore({ safeStorage: storage, ...fs, path: 'k', checkMode: true }).set('expk_1_x'), /no real encryption/);
    assert.equal(fs.files.size, 0);
  }
  assert.equal(encryptionUsable(fakeSafeStorage(true, 'gnome_libsecret')), true);
  assert.equal(encryptionUsable(fakeSafeStorage(true)), true);
  assert.equal(encryptionUsable(fakeSafeStorage(true, 'basic_text')), false);
  const fs = fakeFs();
  const strict = createKeyStore({ safeStorage: fakeSafeStorage(true, 'basic_text'), ...fs, path: 'k', checkMode: true });
  const loose = createKeyStore({ safeStorage: fakeSafeStorage(true, 'basic_text'), ...fs, path: 'k', allowPlaintext: true, checkMode: true });
  await loose.set('expk_1_x');
  assert.match(fs.files.get('k')?.data ?? '', /"encrypted":false/);
  assert.equal(await loose.get(), 'expk_1_x');
  await assert.rejects(strict.get(), /plain-text key/);
  fs.files.set('enc', { data: JSON.stringify({ v: 1, encrypted: true, data: 'AAAA' }), mode: 0o600 });
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(false), ...fs, path: 'enc', checkMode: true }).get(), /app\.whenReady/);
  fs.files.set('bad', { data: 'garbage', mode: 0o600 });
  await assert.rejects(createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, path: 'bad', checkMode: true }).get(), /cannot be read/);
  const broken = createKeyStore({ safeStorage: fakeSafeStorage(true), ...fs, readFile: async () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }, path: 'p' });
  await assert.rejects(broken.get(), /EACCES/);
});
