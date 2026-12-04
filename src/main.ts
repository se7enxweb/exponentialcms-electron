/**
 * The main-process half of @exponentialcms/electron. The client, and with it the API key, lives in the main process
 * only; a renderer asks for a named operation of an allow-list over IPC and gets plain data back:
 *
 *   // main.ts
 *   import { app, ipcMain, safeStorage } from 'electron';
 *   import { readFile, writeFile } from 'node:fs/promises';
 *   import { createClient, apiKey } from '@exponentialcms/client';
 *   import { createKeyStore, exposeExponential } from '@exponentialcms/electron/main';
 *
 *   const keys = createKeyStore({ safeStorage, readFile, writeFile, path: join(app.getPath('userData'), 'exponential.key') });
 *   const key = await keys.get();
 *   const client = createClient({ url: 'https://www.example.com', siteaccess: 'site', ...(key ? { auth: apiKey(key) } : {}) });
 *   exposeExponential({ ipcMain, client, allowedOrigins: ['app://bundle'], operations: {
 *     article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
 *   } });
 *
 * Electron's own types are not imported: the parameters are structural, so this package never installs electron.
 */

import { isMutationDocument, type ExponentialClient } from '@exponentialcms/client';

/** The channel the renderer and the main process talk on by default. */
export const DEFAULT_CHANNEL = 'exponential';

/** The part of an IpcMainInvokeEvent the handler reads: the frame that sent the request. */
export interface IpcMainInvokeEventLike {
  senderFrame: { url: string } | null;
}

/** The part of Electron's ipcMain the handler uses. */
export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown): void;
  removeHandler(channel: string): void;
}

/** One operation a renderer may run, by its name. */
export interface ExponentialOperation {
  /** The GraphQL document. Values reach it only as variables. */
  document: string;
  /** true for a mutation; a mutation document without it is refused when the handler is set up. */
  mutation?: boolean;
}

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

/** Why a request was refused or failed. */
export type ExponentialBridgeErrorCode = 'forbidden-origin' | 'unknown-operation' | 'invalid-variables' | 'request-failed';

/** The answer a renderer gets: plain data, never an Error object, a stack trace or a header. */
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
 * The origin of an address as allowedOrigins writes it: scheme://host[:port] for every scheme, so app://bundle and
 * file:// can be compared (Node's URL gives "null" as the origin of both). null for an address that cannot be parsed.
 *
 *   originOf('app://bundle/index.html'); // 'app://bundle'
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
 * Checks that a value is plain JSON: null, booleans, finite numbers, strings, arrays and plain objects, not too deep
 * and not too big. Throws a TypeError otherwise (a function, a class instance, a Date, a Map, __proto__ as a key ...).
 *
 *   assertPlainJson({ id: 42 }); // fine
 *   assertPlainJson({ when: new Date() }); // throws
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

/** The plain-object form of an error thrown by the client: kind, status, GraphQL codes and a redacted message. */
export function errorResult(error: unknown): ExponentialBridgeResult<never> {
  const details: Extract<ExponentialBridgeResult, { ok: false }>['error'] = { code: 'request-failed', message: 'The request failed' };
  if (error instanceof Error) {
    details.message = redact(error.message) || 'The request failed';
    const kind: unknown = (error as { kind?: unknown }).kind;
    if (typeof kind === 'string') details.kind = kind;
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
 * Registers ipcMain.handle(channel) for the renderers: they run named operations of the allow-list with plain JSON
 * variables, from allowed origins only, and get an ExponentialBridgeResult. Returns a function that removes the
 * handler again.
 *
 *   const dispose = exposeExponential({ ipcMain, client, allowedOrigins: ['app://bundle'], operations: {
 *     article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
 *     rename: { document: 'mutation ($id: Int!, $name: String!) { ... }', mutation: true },
 *   } });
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
    const normalized = origin === 'file://' ? 'file://' : originOf(origin);
    if (!normalized) throw new TypeError(`${origin} is not an origin`);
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

/** The part of Electron's safeStorage the key store uses. */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Uint8Array;
  decryptString(encrypted: Uint8Array): string;
}

export interface KeyStoreOptions {
  safeStorage: SafeStorageLike;
  /** fs.promises.readFile (or a fake): the stored file, or a rejection with code ENOENT when there is none. */
  readFile: (path: string, encoding: 'utf8') => Promise<string>;
  /** fs.promises.writeFile (or a fake); called with mode 0o600. */
  writeFile: (path: string, data: string, options: { encoding: 'utf8'; mode: number }) => Promise<void>;
  /** fs.promises.chmod, to set 0600 on a file that existed already (writeFile's mode only applies to a new file). */
  chmod?: (path: string, mode: number) => Promise<void>;
  /** fs.promises.unlink, needed for clear(). */
  unlink?: (path: string) => Promise<void>;
  /** Where the key is kept, e.g. join(app.getPath('userData'), 'exponential.key'). */
  path: string;
  /**
   * Store the key unencrypted when the system has no encryption (a Linux session without a keyring). Off by default:
   * the store then refuses to write. Set it only when you accept a plain-text key on disk.
   */
  allowPlaintext?: boolean;
}

export interface KeyStore {
  /** The stored key, or null when none is stored. */
  get(): Promise<string | null>;
  /** Stores a key (expk_...), encrypted with safeStorage. */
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

/**
 * Keeps an API key on disk, encrypted with Electron's safeStorage (the OS keychain, DPAPI or the Linux keyring), in a
 * file with mode 0600. It refuses to write or read a plain-text key unless allowPlaintext is set.
 *
 *   const keys = createKeyStore({ safeStorage, readFile, writeFile, chmod, path: join(app.getPath('userData'), 'exponential.key') });
 *   await keys.set('expk_...');
 *   const key = await keys.get();
 */
export function createKeyStore(options: KeyStoreOptions): KeyStore {
  const allowPlaintext = options.allowPlaintext === true;
  return {
    async get() {
      let text: string;
      try {
        text = await options.readFile(options.path, 'utf8');
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'ENOENT') return null;
        throw error;
      }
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
        throw new Error('exponential: the key is encrypted but encryption is not available in this session');
      }
      return options.safeStorage.decryptString(fromBase64(stored.data));
    },
    async set(key) {
      if (typeof key !== 'string' || !/^expk_\S+$/.test(key)) {
        throw new TypeError('An Exponential API key starts with expk_');
      }
      let stored: StoredKey;
      if (options.safeStorage.isEncryptionAvailable()) {
        stored = { v: 1, encrypted: true, data: toBase64(options.safeStorage.encryptString(key)) };
      } else if (allowPlaintext) {
        stored = { v: 1, encrypted: false, data: key };
      } else {
        throw new Error('exponential: encryption is not available, so the key is not stored (allowPlaintext is not set)');
      }
      await options.writeFile(options.path, JSON.stringify(stored), { encoding: 'utf8', mode: 0o600 });
      await options.chmod?.(options.path, 0o600);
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
