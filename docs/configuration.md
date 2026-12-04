# Configuration reference

**What this is.** Every option of `@exponentialcms/electron`: `exposeExponential()`, `ExponentialOperation`,
`createKeyStore()`, `assertPlainJson()` and `exponentialBridge()`, each with type, default and an example; plus the
Electron and site settings that matter. **When to use it.** Whenever you set an option.

Quick example, `exposeExponential()` with every option:

```ts
import { ipcMain } from 'electron';
import { exposeExponential } from '@exponentialcms/electron/main';

const dispose = exposeExponential({
  ipcMain,                                   // required
  client,                                    // required: anything with request()
  operations: {                              // required: the allow-list
    article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
  },
  allowedOrigins: ['app://bundle'],          // required, not empty
  channel: 'exponential',                    // default
  maxVariablesBytes: 65_536,                 // default
  maxDepth: 32,                              // default
});
```

## `exposeExponential(options)` (`ExposeExponentialOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `ipcMain` | `IpcMainLike` | (required) | Electron's `ipcMain`, or a fake with `handle()` and `removeHandler()`. |
| `client` | `Pick<ExponentialClient, 'request'>` | (required) | Runs the operations. Usually `createClient(...)` from `@exponentialcms/client`; captured once, so expose again after the key changes. |
| `operations` | `Record<string, ExponentialOperation>` | (required) | The allow-list, by name. Names are case-sensitive. An empty object is allowed (nothing can run). |
| `allowedOrigins` | `string[]` | (required) | Origins of the pages that may ask, written exactly as `originOf()` gives them. At least one. |
| `channel` | `string` | `'exponential'` (`DEFAULT_CHANNEL`) | The IPC channel; the bridge must use the same. |
| `maxVariablesBytes` | `number` | `65536` | Largest variables object, in bytes of its JSON (UTF-8). |
| `maxDepth` | `number` | `32` | Deepest nesting of the variables (the object itself is depth 0). |

Setup errors (thrown at once, as `TypeError`):

| Message | Cause |
|---|---|
| `The operation <name> has no document` | a missing, non-string or blank `document` |
| `The operation <name> is a mutation: mark it with mutation: true` | the document's first operation is a mutation |
| `<entry>: pages from files are allowed with exactly "file://" ...` | a `file:` entry with a path |
| `<entry> is not an origin` | not parseable, or `about:`/`data:`/`blob:`/`javascript:`, or no host |
| `<entry> is not written as an origin; write <normalized>` | a path, a trailing slash, upper case, a default port |
| `allowedOrigins is empty: no page could ask` | `[]` |

Electron itself throws `Attempted to register a second handler for '<channel>'` when a handler is already
registered on the channel: call the returned dispose function first.

## `ExponentialOperation`

| Field | Type | Default | Description |
|---|---|---|---|
| `document` | `string` | (required) | The GraphQL document. Values reach it only as variables. |
| `mutation` | `boolean` | `false` | Must be `true` for a mutation document. Passed to the client as `{ mutation: true }`: `POST`, never retried. |

```ts
import type { ExponentialOperation } from '@exponentialcms/electron/main';

const operations: Record<string, ExponentialOperation> = {
  article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
  publish: { document: 'mutation ($id: Int!, $version: Int!) { publishDraft(id: $id, version: $version) { status } }', mutation: true },
};
```

## `createKeyStore(options)` (`KeyStoreOptions`)

| Option | Type | Default | Description |
|---|---|---|---|
| `safeStorage` | `SafeStorageLike` | (required) | Electron's `safeStorage`. |
| `readFile` | `(path, 'utf8') => Promise<string>` | (required) | `fs.promises.readFile`; a rejection with `code: 'ENOENT'` means "no key". |
| `writeFile` | `(path, data, { encoding, mode, flag }) => Promise<void>` | (required) | `fs.promises.writeFile`; called with mode `0o600` and flag `'wx'`. |
| `rename` | `(from, to) => Promise<void>` | (required) | `fs.promises.rename`. |
| `stat` | `(path) => Promise<{ mode: number }>` | (required) | `fs.promises.stat`, for the mode check. |
| `chmod` | `(path, mode) => Promise<void>` | none | `fs.promises.chmod`; sets 0600 on the temporary file (useful when a umask added bits). |
| `unlink` | `(path) => Promise<void>` | none | `fs.promises.unlink`; needed by `clear()`, and removes a temporary file after a failed write. |
| `path` | `string` | (required) | The key file, e.g. `join(app.getPath('userData'), 'exponential.key')`. |
| `allowPlaintext` | `boolean` | `false` | Store and read a key in clear when there is no real encryption. |
| `checkMode` | `boolean` | `true`, except on Windows | Require mode 0600 on the key file and the temporary file. |

```ts
import { app, safeStorage } from 'electron';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { createKeyStore } from '@exponentialcms/electron/main';

const keys = createKeyStore({ safeStorage, ...fs, path: join(app.getPath('userData'), 'exponential.key'), allowPlaintext: false });
```

## `assertPlainJson(value, options)`

| Option | Type | Default | Description |
|---|---|---|---|
| `maxBytes` | `number` | `65536` | Largest JSON size in UTF-8 bytes. |
| `maxDepth` | `number` | `32` | Deepest nesting. |

## `exponentialBridge(ipcRenderer, channel)`

| Parameter | Type | Default | Description |
|---|---|---|---|
| `ipcRenderer` | `IpcRendererLike` | (required) | Electron's `ipcRenderer`. |
| `channel` | `string` | `'exponential'` | The channel of `exposeExponential()`. |

`run(name, variables)`: `name` a non-empty string, `variables` default `{}`.

## Electron settings that matter

| Setting | Recommended | Why |
|---|---|---|
| `webPreferences.contextIsolation` | `true` (default since Electron 12) | the page cannot reach the preload's `ipcRenderer` |
| `webPreferences.sandbox` | `true` (default since Electron 20) | the renderer has no Node.js |
| `webPreferences.nodeIntegration` | `false` (default) | the same |
| a custom protocol (`protocol.handle`) | `app://bundle` | a narrower origin than `file://` |
| `will-navigate` and `setWindowOpenHandler` | deny what you do not expect | the origin check is a second line |

## Client options

The `client` you pass is a normal `@exponentialcms/client` client: `siteaccess`, `auth`, `timeoutMs`, `retry` and the
rest apply as documented there. A desktop app usually wants a shorter `timeoutMs` (10 s) so the UI can show "offline"
quickly; see [offline.md](offline.md).

## Site settings

The site must have the GraphQL API on in the siteaccess. A desktop app calls from the main process, which is not a
browser: **no CORS** settings are needed. A key needs `graphql:read` (and `graphql:write` for mutations). See
[exponential-background.md](exponential-background.md).
