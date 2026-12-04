# Testing

**What this is.** How to test an app built on `@exponentialcms/electron` without launching Electron: fake `ipcMain`,
`ipcRenderer` and `safeStorage`, a mock site, real files for the key store; and what still needs an end-to-end
test. **When to use it.** Unit tests and CI.

Quick example: connect the handler and the bridge with two small fakes.

```ts
import { createClient, type FetchLike } from '@exponentialcms/client';
import { exposeExponential, type IpcMainInvokeEventLike, type IpcMainLike } from '@exponentialcms/electron/main';
import { exponentialBridge } from '@exponentialcms/electron/preload';

const handlers = new Map<string, (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown>();
const ipcMain: IpcMainLike = { handle: (c, l) => void handlers.set(c, l), removeHandler: (c) => void handlers.delete(c) };
const fetch: FetchLike = async () => Response.json({ data: { node: { name: 'Home' } } });

exposeExponential({ ipcMain, client: createClient({ url: 'https://test.invalid', fetch }), allowedOrigins: ['app://bundle'],
  operations: { home: { document: '{ node(id: 2) { name } }' } } });
const bridge = exponentialBridge({ invoke: async (channel, ...args) => handlers.get(channel)?.({ senderFrame: { url: 'app://bundle/' } }, ...args) });
console.log(await bridge.run('home')); // { node: { name: 'Home' } }
```

## Why it works

Every Electron object this package touches is typed structurally (`IpcMainLike`, `IpcRendererLike`,
`SafeStorageLike`, the file functions of `KeyStoreOptions`). A test passes objects of the same shape.

## The stand-ins of the examples

[`examples/_mock/electron.ts`](../examples/_mock/electron.ts) has:

| Stand-in | Does |
|---|---|
| `fakeIpc()` | an `ipcMain` and `rendererFor(frameUrl)` renderers wired together; copies arguments and answers with `structuredClone` like Electron; throws Electron's errors for a second handler and for a missing one |
| `fakeSafeStorage({ available, backend })` | encrypts reversibly; `backend` makes `getSelectedStorageBackend()` answer (`basic_text`, `gnome_libsecret`) |

[`examples/_mock/site.ts`](../examples/_mock/site.ts) answers like `/api/graphql`, by operation name, with the
server's headers and error shapes.

## What to test

| Test | How |
|---|---|
| each operation of your allow-list returns what the page expects | the mock site + the bridge |
| pages of other origins are refused | `rendererFor('https://evil.example/')` gets `forbidden-origin` |
| your page handles each error code | answers from the mock site: an error, a 503, `fail: new TypeError()` |
| mutations are marked | `exposeExponential()` throws at setup otherwise: a test that calls it is enough |
| the key store | real `node:fs/promises` in a temporary folder + `fakeSafeStorage()`; check the file never holds the key, mode 0600 |
| no keyring | `fakeSafeStorage({ backend: 'basic_text' })` refuses without `allowPlaintext` |

## Validating your operations against the site

The mock does not know the site's schema. Validate the allow-list's documents in CI against a test site (never
production), for example by storing them as persisted queries in dry-run mode (`./console exp:graphql:persist <dir>`
checks every file and stores nothing), or with `@exponentialcms/mock`, which runs real GraphQL against a schema.

## End-to-end

A few tests with Electron itself (Playwright's `_electron`, or WebdriverIO) catch what fakes cannot: the preload
bundle loads under the sandbox, the custom protocol serves the page with the expected origin, `safeStorage` works on
each OS. Run them on the three operating systems before a release.
