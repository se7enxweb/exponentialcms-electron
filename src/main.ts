/**
 * The main-process half of @exponentialcms/electron. The client, and with it the API key, lives in the main process
 * only; a renderer asks for a named operation of an allow-list over IPC and gets plain data back:
 *
 *   // main.ts
 *   import { app, ipcMain, safeStorage } from 'electron';
 *   import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
 *   import { createClient, apiKey } from '@exponentialcms/client';
 *   import { createKeyStore, exposeExponential } from '@exponentialcms/electron/main';
 *
 *   await app.whenReady(); // safeStorage works only once the app is ready
 *   const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink,
 *                                 path: join(app.getPath('userData'), 'exponential.key') });
 *   const key = await keys.get();
 *   const client = createClient({ url: 'https://www.example.com', siteaccess: 'site', ...(key ? { auth: apiKey(key) } : {}) });
 *   exposeExponential({ ipcMain, client, allowedOrigins: ['app://bundle'], operations: {
 *     article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
 *   } });
 *
 * Electron's own types are not imported: the parameters are structural, so this package never installs electron.
 */

import { isMutationDocument, type ExponentialClient } from '@exponentialcms/client';

/**
 * The IPC channel the renderer and the main process talk on by default: `exponential`. Pass another name to
 * `exposeExponential({ channel })` and `exponentialBridge(ipcRenderer, channel)` together (for example two sites in one
 * app).
 *
 * @example
 * ```ts
 * import { DEFAULT_CHANNEL } from '@exponentialcms/electron/main';
 *
 * console.log(DEFAULT_CHANNEL); // 'exponential'
 * ```
 */
export const DEFAULT_CHANNEL = 'exponential';

/**
 * The part of Electron's `IpcMainInvokeEvent` the handler reads: the frame that sent the request. Its URL decides
 * the origin check; a frame that is gone (`null`) is refused.
 *
 * @example
 * ```ts
 * import type { IpcMainInvokeEventLike } from '@exponentialcms/electron/main';
 *
 * const fromBundle: IpcMainInvokeEventLike = { senderFrame: { url: 'app://bundle/index.html' } };
 * const fromGoneFrame: IpcMainInvokeEventLike = { senderFrame: null };
 * ```
 */
export interface IpcMainInvokeEventLike {
  senderFrame: { url: string } | null;
}

/**
 * The part of Electron's `ipcMain` the handler uses: `handle()` and `removeHandler()`. Electron's own `ipcMain`
 * fits; so does a fake in tests.
 *
 * @example
 * ```ts
 * import type { IpcMainInvokeEventLike, IpcMainLike } from '@exponentialcms/electron/main';
 *
 * // a fake ipcMain for tests: keeps the handler so the test can call it like Electron would
 * const handlers = new Map<string, (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown>();
 * const fakeIpcMain: IpcMainLike = {
 *   handle: (channel, listener) => void handlers.set(channel, listener),
 *   removeHandler: (channel) => void handlers.delete(channel),
 * };
 * ```
 */
export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

/**
 * One operation a renderer may run, by its name: a fixed GraphQL document, and `mutation: true` when it changes
 * content. A renderer never sends a document; values reach the document only as variables.
 *
 * @example
 * ```ts
 * import type { ExponentialOperation } from '@exponentialcms/electron/main';
 *
 * const article: ExponentialOperation = { document: 'query ($id: Int) { node(id: $id) { name } }' };
 * const hide: ExponentialOperation = { document: 'mutation ($nodeId: Int!) { hideContent(nodeId: $nodeId) { status } }', mutation: true };
 * ```
 */
export interface ExponentialOperation {
  /** The GraphQL document. Values reach it only as variables. */
  document: string;
  /** true for a mutation; a mutation document without it is refused when the handler is set up. */
  mutation?: boolean;
}

/**
 * The options of {@link exposeExponential}. `ipcMain`, `client`, `operations` and `allowedOrigins` are required.
 *
 * @example
 * ```ts
 * import { ipcMain } from 'electron';
 * import type { ExposeExponentialOptions } from '@exponentialcms/electron/main';
 *
 * const options: ExposeExponentialOptions = {
 *   ipcMain,
 *   client,
 *   operations: { article: { document: 'query ($id: Int) { node(id: $id) { name } }' } },
 *   allowedOrigins: ['app://bundle'],
 *   channel: 'exponential',
 *   maxVariablesBytes: 65_536,
 *   maxDepth: 32,
 * };
 * ```
 */
export interface ExposeExponentialOptions {
  ipcMain: IpcMainLike;
  client: Pick<ExponentialClient, 'request'>;
  /** The operations a renderer may run, by name. A renderer can never send a document of its own. */
  operations: Record<string, ExponentialOperation>;
  /**
   * The origins of the pages that may ask: https://app.example.com, app://bundle (any custom scheme with its host),
   * or file:// for pages loaded from files (every local file, so prefer a custom protocol).
   */
  allowedOrigins: string[];
  /** Default: exponential. */
  channel?: string;
  /** The largest variables object, in bytes of its JSON. Default: 65 536. */
  maxVariablesBytes?: number;
  /** The deepest nesting of the variables. Default: 32. */
  maxDepth?: number;
}

/**
 * Why a request was refused or failed: `forbidden-origin` (the page may not ask), `unknown-operation` (no such
 * name, or no name), `invalid-variables` (not a plain JSON object within the limits), `request-failed` (the client
 * threw: GraphQL errors, HTTP, network, timeout ...).
 *
 * @example
 * ```ts
 * import type { ExponentialBridgeErrorCode } from '@exponentialcms/electron/main';
 *
 * function userText(code: ExponentialBridgeErrorCode): string {
 *   switch (code) {
 *     case 'forbidden-origin': return 'This window may not load content.';
 *     case 'unknown-operation': return 'This app version does not know that request.';
 *     case 'invalid-variables': return 'The request was malformed.';
 *     case 'request-failed': return 'The site could not answer.';
 *   }
 * }
 * ```
 */
export type ExponentialBridgeErrorCode = 'forbidden-origin' | 'unknown-operation' | 'invalid-variables' | 'request-failed';

/**
 * The answer on the channel: `{ ok: true, data }`, or `{ ok: false, error: { code, message, kind?, codes?, status? } }`.
 * Always plain data: never an Error object, a stack trace or a header.
 *
 * @example
 * ```ts
 * import type { ExponentialBridgeResult } from '@exponentialcms/electron/main';
 *
 * function show(result: ExponentialBridgeResult<{ node: { name: string } | null }>): string {
 *   if (result.ok) return result.data.node?.name ?? 'not found';
 *   return `${result.error.code}${result.error.codes ? ' ' + result.error.codes.join(',') : ''}: ${result.error.message}`;
 * }
 * ```
 */
export type ExponentialBridgeResult<TData = unknown> =
  | { ok: true; data: TData }
  | {
      ok: false;
      error: {
        code: ExponentialBridgeErrorCode;
        message: string;
        /** The kind of a failed request (graphql, http, network, timeout, ...), when there is one. */
        kind?: string;
        /** The GraphQL error codes (FORBIDDEN, NOT_FOUND ...) of a graphql failure. */
        codes?: string[];
        status?: number;
      };
    };

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * The origin of an address as `allowedOrigins` writes it: `scheme://host[:port]` for every scheme, so `app://bundle`
 * and `file://` can be compared (Node's `URL` gives `"null"` as the origin of both). `file:` addresses give `file://`;
 * `about:`, `data:`, `blob:` and `javascript:` addresses, addresses without a host, and addresses that cannot be parsed
 * give `null`.
 *
 * @param address - A full address, usually `event.senderFrame.url`.
 *
 * @example
 * ```ts
 * import { originOf } from '@exponentialcms/electron/main';
 *
 * originOf('app://Bundle/index.html');      // 'app://bundle'
 * originOf('https://app.example.com:8443/x'); // 'https://app.example.com:8443'
 * originOf('file:///C:/app/index.html');    // 'file://'
 * originOf('about:blank');                  // null
 * ```
 */
export function originOf(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol === 'file:') return 'file://';
  if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin;
  if (url.protocol === 'about:' || url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'javascript:') return null;
  if (!url.host) return null;
  return `${url.protocol}//${url.host.toLowerCase()}`;
}

/**
 * Checks that a value is plain JSON: `null`, booleans, finite numbers, strings, arrays and plain objects, at most
 * `maxDepth` (32) levels deep and `maxBytes` (65 536) bytes of JSON. Throws a `TypeError` otherwise: a function, a
 * class instance, a `Date`, a `Map`, a symbol key, an accessor, `NaN` or `Infinity`, or the keys `__proto__`,
 * `constructor` and `prototype`.
 *
 * @param value - The value to check.
 * @param options - `maxBytes` (default 65 536) and `maxDepth` (default 32).
 * @throws TypeError naming what is wrong.
 *
 * @example
 * ```ts
 * import { assertPlainJson } from '@exponentialcms/electron/main';
 *
 * assertPlainJson({ id: 42, tags: ['a', 'b'] });      // fine
 * try {
 *   assertPlainJson({ when: new Date() });           // an object that is not a plain object
 * } catch (error) {
 *   console.warn((error as Error).message);
 * }
 * assertPlainJson({ text: 'x'.repeat(100) }, { maxBytes: 1024, maxDepth: 4 });
 * ```
 */
export function assertPlainJson(value: unknown, options: { maxBytes?: number; maxDepth?: number } = {}): void {
  const maxDepth = options.maxDepth ?? 32;
  const walk = (item: unknown, depth: number): void => {
    if (depth > maxDepth) throw new TypeError(`nested deeper than ${maxDepth}`);
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new TypeError('a number that is not finite');
      return;
    }
    if (typeof item !== 'object') throw new TypeError(`a value of type ${typeof item}`);
    const proto: unknown = Object.getPrototypeOf(item);
    if (Array.isArray(item)) {
      if (proto !== Array.prototype) throw new TypeError('an array with another prototype');
      for (const entry of item) walk(entry, depth + 1);
      return;
    }
    if (proto !== Object.prototype && proto !== null) throw new TypeError('an object that is not a plain object');
    if (Object.getOwnPropertySymbols(item).length > 0) throw new TypeError('a symbol key');
    for (const key of Object.getOwnPropertyNames(item)) {
      if (FORBIDDEN_KEYS.has(key)) throw new TypeError(`the key ${key}`);
      const descriptor = Object.getOwnPropertyDescriptor(item, key);
      if (!descriptor || !('value' in descriptor)) throw new TypeError(`an accessor at ${key}`);
      walk(descriptor.value, depth + 1);
    }
  };
  walk(value, 0);
  const maxBytes = options.maxBytes ?? 65_536;
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes > maxBytes) throw new TypeError(`${bytes} bytes, more than ${maxBytes}`);
}

/** Removes what looks like a credential from a message that leaves the main process. */
function redact(message: string): string {
  return message
    .replace(/expk_[^\s"',;]+/g, 'expk_[redacted]')
    .replace(/\b(Bearer|Basic)\s+[^\s"',;]+/gi, '$1 [redacted]')
    .slice(0, 1000);
}

function failure(code: ExponentialBridgeErrorCode, message: string): ExponentialBridgeResult<never> {
  return { ok: false, error: { code, message } };
}

/** The fixed message of each failure kind: what a server, a proxy or the network said never reaches the renderer. */
const KIND_MESSAGES: Record<string, string> = {
  http: 'The site answered with an error',
  'rate-limited': 'Too many requests; try again later',
  'shield-challenge': 'The site asked for a challenge this app cannot answer',
  network: 'The site cannot be reached',
  timeout: 'The request timed out',
  aborted: 'The request was aborted',
  'invalid-response': 'The site sent an answer that cannot be read',
};

/**
 * The plain-object answer of an error thrown by the client: `code: 'request-failed'`, the `kind`, the HTTP `status`,
 * the GraphQL `codes`, and a fixed message per kind. Only a GraphQL error carries the server's message, with anything
 * that looks like a key (`expk_...`) or a `Bearer`/`Basic` credential removed, cut at 1000 characters.
 *
 * @param error - Whatever the client threw.
 *
 * @example
 * ```ts
 * import { ExponentialHttpError } from '@exponentialcms/client';
 * import { errorResult } from '@exponentialcms/electron/main';
 *
 * const result = errorResult(new ExponentialHttpError(502, '<html>Bad gateway</html>'));
 * // { ok: false, error: { code: 'request-failed', message: 'The site answered with an error', kind: 'http', status: 502 } }
 * ```
 */
export function errorResult(error: unknown): ExponentialBridgeResult<never> {
  const details: Extract<ExponentialBridgeResult, { ok: false }>['error'] = { code: 'request-failed', message: 'The request failed' };
  if (error instanceof Error) {
    const kind: unknown = (error as { kind?: unknown }).kind;
    if (typeof kind === 'string') {
      details.kind = kind;
      if (kind === 'graphql') details.message = redact(error.message) || 'The request failed';
      else details.message = KIND_MESSAGES[kind] ?? 'The request failed';
    }
    const status: unknown = (error as { status?: unknown }).status;
    if (typeof status === 'number') details.status = status;
    const errors: unknown = (error as { errors?: unknown }).errors;
    if (Array.isArray(errors)) {
      details.codes = errors.map((e: unknown) => {
        const code: unknown = (e as { extensions?: { code?: unknown } } | null)?.extensions?.code;
        return typeof code === 'string' ? code : 'UNKNOWN';
      });
    }
  }
  return { ok: false, error: details };
}

/**
 * Registers `ipcMain.handle(channel)` for the renderers. A renderer names an operation of the allow-list and passes
 * plain JSON variables; the handler checks the sending frame's origin, the name and the variables, runs the operation
 * with the client, and answers an {@link ExponentialBridgeResult}. Returns a function that removes the handler.
 *
 * Checked once, at setup (throws `TypeError`): every operation has a document; a mutation document is marked
 * `mutation: true`; every entry of `allowedOrigins` is written exactly as an origin (`file://` exactly, for files);
 * `allowedOrigins` is not empty.
 *
 * @param options - See {@link ExposeExponentialOptions}.
 * @returns A function that calls `ipcMain.removeHandler(channel)`.
 *
 * @example
 * ```ts
 * import { app, ipcMain } from 'electron';
 * import { exposeExponential } from '@exponentialcms/electron/main';
 *
 * const dispose = exposeExponential({
 *   ipcMain,
 *   client,
 *   allowedOrigins: ['app://bundle'],
 *   operations: {
 *     article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
 *     hide: { document: 'mutation ($nodeId: Int!) { hideContent(nodeId: $nodeId) { status } }', mutation: true },
 *   },
 * });
 * app.on('will-quit', dispose);
 * ```
 */
export function exposeExponential(options: ExposeExponentialOptions): () => void {
  const channel = options.channel ?? DEFAULT_CHANNEL;
  const operations = new Map<string, ExponentialOperation>();
  for (const name of Object.keys(options.operations)) {
    const operation = options.operations[name];
    if (!operation || typeof operation.document !== 'string' || operation.document.trim() === '') {
      throw new TypeError(`The operation ${name} has no document`);
    }
    if (isMutationDocument(operation.document) && operation.mutation !== true) {
      throw new TypeError(`The operation ${name} is a mutation: mark it with mutation: true`);
    }
    operations.set(name, { document: operation.document, mutation: operation.mutation === true });
  }
  const origins = new Set<string>();
  for (const origin of options.allowedOrigins) {
    // written exactly as originOf() gives it: a path, a trailing slash or upper case would silently mean something else
    if (/^file:/i.test(origin) && origin !== 'file://') {
      throw new TypeError(`${origin}: pages from files are allowed with exactly "file://" (every local file), nothing narrower`);
    }
    const normalized = originOf(origin);
    if (!normalized) throw new TypeError(`${origin} is not an origin`);
    if (normalized !== origin) throw new TypeError(`${origin} is not written as an origin; write ${normalized}`);
    origins.add(normalized);
  }
  if (origins.size === 0) throw new TypeError('allowedOrigins is empty: no page could ask');

  options.ipcMain.handle(channel, async (event, request: unknown): Promise<ExponentialBridgeResult> => {
    const frameUrl = event?.senderFrame?.url;
    const origin = typeof frameUrl === 'string' ? originOf(frameUrl) : null;
    if (origin === null || !origins.has(origin)) {
      return failure('forbidden-origin', 'This page may not ask for Exponential content');
    }
    if (typeof request !== 'object' || request === null) {
      return failure('unknown-operation', 'The request names no operation');
    }
    const name: unknown = (request as { name?: unknown }).name;
    const operation = typeof name === 'string' ? operations.get(name) : undefined;
    if (!operation) {
      return failure('unknown-operation', 'This operation is not allowed');
    }
    const variables: unknown = (request as { variables?: unknown }).variables ?? {};
    if (typeof variables !== 'object' || variables === null || Array.isArray(variables)) {
      return failure('invalid-variables', 'The variables are not an object');
    }
    try {
      const limits: { maxBytes?: number; maxDepth?: number } = {};
      if (options.maxVariablesBytes !== undefined) limits.maxBytes = options.maxVariablesBytes;
      if (options.maxDepth !== undefined) limits.maxDepth = options.maxDepth;
      assertPlainJson(variables, limits);
    } catch (error) {
      return failure('invalid-variables', `The variables are not plain JSON: ${error instanceof Error ? error.message : 'refused'}`);
    }
    try {
      const data = await options.client.request(operation.document, variables as Record<string, unknown>, { mutation: operation.mutation === true });
      return { ok: true, data };
    } catch (error) {
      return errorResult(error);
    }
  });
  return () => options.ipcMain.removeHandler(channel);
}

/**
 * The part of Electron's `safeStorage` the key store uses. `getSelectedStorageBackend()` exists on Linux in Electron
 * 25 and later; the key store treats its answers `basic_text` and `unknown` as no encryption.
 *
 * @example
 * ```ts
 * import type { SafeStorageLike } from '@exponentialcms/electron/main';
 *
 * // a fake for tests: "encrypts" by reversing, and reports a real backend
 * const fakeSafeStorage: SafeStorageLike = {
 *   isEncryptionAvailable: () => true,
 *   encryptString: (text) => new TextEncoder().encode([...text].reverse().join('')),
 *   decryptString: (bytes) => [...new TextDecoder().decode(bytes)].reverse().join(''),
 *   getSelectedStorageBackend: () => 'gnome_libsecret',
 * };
 * ```
 */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Uint8Array;
  decryptString(encrypted: Uint8Array): string;
  /**
   * Linux only (Electron 25+): the secret store in use. "basic_text" (a hard-coded password) and "unknown" are no
   * protection, so the key store treats them as no encryption.
   */
  getSelectedStorageBackend?(): string;
}

/**
 * The options of {@link createKeyStore}: `safeStorage`, the file functions of `node:fs/promises` (or fakes), and the
 * path of the key file. See docs/configuration.md for each with its default.
 *
 * @example
 * ```ts
 * import { app, safeStorage } from 'electron';
 * import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
 * import { join } from 'node:path';
 * import type { KeyStoreOptions } from '@exponentialcms/electron/main';
 *
 * const options: KeyStoreOptions = {
 *   safeStorage, readFile, writeFile, rename, stat, chmod, unlink,
 *   path: join(app.getPath('userData'), 'exponential.key'),
 *   allowPlaintext: false,
 * };
 * ```
 */
export interface KeyStoreOptions {
  safeStorage: SafeStorageLike;
  /** fs.promises.readFile (or a fake): the stored file, or a rejection with code ENOENT when there is none. */
  readFile: (path: string, encoding: 'utf8') => Promise<string>;
  /** fs.promises.writeFile (or a fake); called for a new temporary file with mode 0o600 and flag 'wx'. */
  writeFile: (path: string, data: string, options: { encoding: 'utf8'; mode: number; flag: 'wx' }) => Promise<void>;
  /** fs.promises.rename: replaces the key file with the temporary file in one step. */
  rename: (from: string, to: string) => Promise<void>;
  /** fs.promises.stat: the mode of the file is checked (0600) before it is used or put in place. */
  stat: (path: string) => Promise<{ mode: number }>;
  /** fs.promises.chmod: sets 0600 on the temporary file when the umask removed nothing but added bits. */
  chmod?: (path: string, mode: number) => Promise<void>;
  /** fs.promises.unlink: needed for clear(), and removes a temporary file after a failed write. */
  unlink?: (path: string) => Promise<void>;
  /** Where the key is kept, e.g. join(app.getPath('userData'), 'exponential.key'). */
  path: string;
  /**
   * Store the key unencrypted when the system has no real encryption (a Linux session without a keyring, or the
   * basic_text backend). Off by default: the store then refuses to write. Set it only when you accept a plain-text key
   * on disk.
   */
  allowPlaintext?: boolean;
  /** Check that the file has mode 0600. Default: true, except on Windows (where modes mean nothing). */
  checkMode?: boolean;
}

/**
 * A stored API key: `get()` (the key or `null`), `set(key)` and `clear()`. Call `get()` and `set()` after
 * `app.whenReady()`: `safeStorage` works only then.
 *
 * @example
 * ```ts
 * import type { KeyStore } from '@exponentialcms/electron/main';
 *
 * async function signOut(keys: KeyStore): Promise<void> {
 *   await keys.clear();
 * }
 * async function signIn(keys: KeyStore, key: string): Promise<void> {
 *   await keys.set(key); // throws TypeError unless it starts with expk_
 * }
 * ```
 */
export interface KeyStore {
  /** The stored key, or null when none is stored. Call it after app.whenReady(). */
  get(): Promise<string | null>;
  /** Stores a key (expk_...), encrypted with safeStorage. Call it after app.whenReady(). */
  set(key: string): Promise<void>;
  /** Removes the stored key (needs the unlink option). */
  clear(): Promise<void>;
}

interface StoredKey {
  v: 1;
  encrypted: boolean;
  data: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

const WEAK_BACKENDS = new Set(['basic_text', 'unknown']);

/**
 * Whether `safeStorage` really encrypts: encryption is available, and the Linux backend (when Electron reports one)
 * is not `basic_text` or `unknown`. Call it after `app.whenReady()`.
 *
 * @param safeStorage - Electron's `safeStorage` (or a fake).
 *
 * @example
 * ```ts
 * import { app, safeStorage } from 'electron';
 * import { encryptionUsable } from '@exponentialcms/electron/main';
 *
 * await app.whenReady();
 * if (!encryptionUsable(safeStorage)) {
 *   console.warn('No keyring: the API key cannot be stored encrypted on this system.');
 * }
 * ```
 */
export function encryptionUsable(safeStorage: SafeStorageLike): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const backend = safeStorage.getSelectedStorageBackend?.();
  return backend === undefined || !WEAK_BACKENDS.has(backend);
}

function isWindows(): boolean {
  return (globalThis as { process?: { platform?: string } }).process?.platform === 'win32';
}

function randomSuffix(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Keeps an API key on disk, encrypted with Electron's `safeStorage` (the macOS keychain, DPAPI on Windows, the Linux
 * secret service), in a file with mode 0600 that is replaced in one step: a new temporary file (flag `wx`, mode 0600,
 * mode checked), then a rename over the key file. It refuses to write or read a plain-text key unless
 * `allowPlaintext` is set, and treats the Linux `basic_text` and `unknown` backends as plain text. It refuses a key
 * file whose mode is not 0600 (not checked on Windows).
 *
 * @param options - See {@link KeyStoreOptions}.
 *
 * @example
 * ```ts
 * import { app, safeStorage } from 'electron';
 * import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
 * import { join } from 'node:path';
 * import { createKeyStore } from '@exponentialcms/electron/main';
 *
 * await app.whenReady();
 * const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink,
 *                               path: join(app.getPath('userData'), 'exponential.key') });
 * await keys.set(keyFromYourSettingsDialog);
 * const key = await keys.get(); // the key, or null when none is stored
 * ```
 */
export function createKeyStore(options: KeyStoreOptions): KeyStore {
  const allowPlaintext = options.allowPlaintext === true;
  const checkMode = options.checkMode ?? !isWindows();
  const assertPrivate = async (path: string): Promise<void> => {
    if (!checkMode) return;
    const mode = (await options.stat(path)).mode & 0o777;
    if (mode !== 0o600) {
      throw new Error(`exponential: the key file has mode ${mode.toString(8).padStart(4, '0')}, not 0600 (chmod 600 it, or store the key again)`);
    }
  };
  return {
    async get() {
      let text: string;
      try {
        text = await options.readFile(options.path, 'utf8');
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'ENOENT') return null;
        throw error;
      }
      await assertPrivate(options.path);
      let stored: StoredKey;
      try {
        stored = JSON.parse(text) as StoredKey;
      } catch {
        throw new Error('exponential: the key file cannot be read');
      }
      if (stored?.v !== 1 || typeof stored.data !== 'string' || typeof stored.encrypted !== 'boolean') {
        throw new Error('exponential: the key file cannot be read');
      }
      if (!stored.encrypted) {
        if (!allowPlaintext) throw new Error('exponential: the key file holds a plain-text key and allowPlaintext is not set');
        return stored.data;
      }
      if (!options.safeStorage.isEncryptionAvailable()) {
        throw new Error('exponential: the key is encrypted but encryption is not available in this session (call get() after app.whenReady())');
      }
      return options.safeStorage.decryptString(fromBase64(stored.data));
    },
    async set(key) {
      if (typeof key !== 'string' || !/^expk_\S+$/.test(key)) {
        throw new TypeError('An Exponential API key starts with expk_');
      }
      let stored: StoredKey;
      if (encryptionUsable(options.safeStorage)) {
        stored = { v: 1, encrypted: true, data: toBase64(options.safeStorage.encryptString(key)) };
      } else if (allowPlaintext) {
        stored = { v: 1, encrypted: false, data: key };
      } else {
        throw new Error('exponential: no real encryption is available (none, or the basic_text backend), so the key is not stored (allowPlaintext is not set)');
      }
      // a new file next to the target ('wx': never an existing one, never a symlink), checked, then renamed over it
      const temporary = `${options.path}.${randomSuffix()}.tmp`;
      try {
        await options.writeFile(temporary, JSON.stringify(stored), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
        await options.chmod?.(temporary, 0o600);
        await assertPrivate(temporary);
        await options.rename(temporary, options.path);
      } catch (error) {
        await options.unlink?.(temporary).catch(() => undefined);
        throw error;
      }
    },
    async clear() {
      if (!options.unlink) throw new Error('exponential: clear() needs the unlink option');
      try {
        await options.unlink(options.path);
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code !== 'ENOENT') throw error;
      }
    },
  };
}
