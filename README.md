# @exponentialcms/electron

[![CI](https://github.com/se7enxweb/exponentialcms-electron/actions/workflows/ci.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-electron/actions/workflows/ci.yml) [![Live integration](https://github.com/se7enxweb/exponentialcms-electron/actions/workflows/live.yml/badge.svg)](https://github.com/se7enxweb/exponentialcms-electron/actions/workflows/live.yml) [![License: MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later](https://img.shields.io/badge/license-MIT%20OR%20LGPL--2.1--or--later%20OR%20GPL--2.0--or--later-blue)](LICENSING.md)

[Electron](https://www.electronjs.org) integration for the [Exponential CMS](https://github.com/se7enxweb/exponential),
for developers of desktop apps that show or edit Exponential content: the client, and with it the API key, stays in
the main process. Renderers run named operations of an allow-list over
IPC and get plain data back; the key is stored on disk encrypted with Electron's `safeStorage`. TypeScript, ESM and
CommonJS, Node 20+, no runtime dependencies, and no dependency on `electron` itself (its objects are typed
structurally).

## Install

```bash
npm i @exponentialcms/electron @exponentialcms/client
```

> Not on npm yet: until the first release, install from GitHub instead:
> `npm i github:se7enxweb/exponentialcms-electron github:se7enxweb/exponentialcms-client`.

Peer dependencies: `@exponentialcms/client` ^1.0.0 (required) and `electron` 28 or later (optional: the package never
imports it, its objects are typed structurally). Exponential 6.0 or later with the GraphQL API switched on. More:
[docs/installation.md](docs/installation.md).

> New here? The [5-minute Hello World](https://github.com/se7enxweb/create-exponentialcms/blob/main/docs/getting-started.md) runs Exponential 6 in a container and puts a typed query on a page.

## Quick start

```ts
// main.ts (main process)
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron';
import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apiKey, createClient } from '@exponentialcms/client';
import { createKeyStore, exposeExponential } from '@exponentialcms/electron/main';

app.whenReady().then(async () => {
  // safeStorage works only once the app is ready: call get() and set() after whenReady()
  const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink, path: join(app.getPath('userData'), 'exponential.key') });
  const key = await keys.get();
  const client = createClient({ url: 'https://www.example.com', siteaccess: 'site', ...(key ? { auth: apiKey(key) } : {}) });

  exposeExponential({
    ipcMain,
    client,
    allowedOrigins: ['app://bundle'],
    operations: {
      article: { document: 'query ($id: Int) { node(id: $id) { name } }' },
    },
  });

  new BrowserWindow({ webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
});
```

A sandboxed preload script (`sandbox: true`, the default since Electron 20) can `require()` only `electron` and a few
built-ins, not packages from `node_modules`. Either bundle the preload (esbuild, Vite, webpack) so
`@exponentialcms/electron/preload` is inlined, or write the bridge inline; it is these few lines:

```js
// preload.js: works in a sandboxed renderer without a bundler
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('exponential', {
  async run(name, variables = {}) {
    const answer = await ipcRenderer.invoke('exponential', { name, variables });
    if (answer && answer.ok === true) return answer.data;
    const error = (answer && answer.error) || {};
    throw new Error(`${error.code || 'request-failed'}: ${error.message || 'The request failed'}`);
  },
});
```

```ts
// in the page
const { node } = await window.exponential.run('article', { id: 42 });
```

## Features

- **The key stays in the main process.** The page gets one function, `run(name, variables)`.
- **An allow-list of operations.** Pages name operations; they never send GraphQL. Mutations must be marked.
- **Origin checks on every request**, from the sending frame; exact origins, custom protocols, `file://` only exactly.
- **Plain JSON variables** with size and depth limits; prototype-pollution keys refused.
- **Plain-object errors** with fixed messages; credentials redacted from server messages.
- **An encrypted key store** with `safeStorage`: 0600 file, atomic replace, no plain text unless you allow it.
- **No dependency on `electron`**: structural types, testable with stand-ins.

## API reference

Every export with its full TSDoc and a type-checked example: [docs/api-reference.md](docs/api-reference.md).

| Export | What it does |
|---|---|
| `exposeExponential({ ipcMain, client, operations, allowedOrigins, channel?, maxVariablesBytes?, maxDepth? })` (`/main`) | registers `ipcMain.handle(channel)`; returns a function that removes it |
| `createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod?, unlink?, path, allowPlaintext?, checkMode? })` (`/main`) | `{ get, set, clear }` for an API key encrypted with `safeStorage` in a 0600 file, replaced atomically; call after `app.whenReady()` |
| `encryptionUsable(safeStorage)` (`/main`) | whether `safeStorage` really encrypts (not the Linux `basic_text` or `unknown` backend) |
| `originOf(url)` (`/main`) | `scheme://host[:port]` of an address (`file://` for files, `null` for `about:`, `data:`) |
| `assertPlainJson(value, { maxBytes?, maxDepth? })` (`/main`) | throws unless the value is plain JSON within the limits |
| `errorResult(error)` (`/main`) | the plain-object error answer of a failed request |
| `exponentialBridge(ipcRenderer, channel?)` (`/preload`) | `{ run(name, variables) }` for `contextBridge.exposeInMainWorld` |
| `DEFAULT_CHANNEL` | `'exponential'` |

The answer on the channel is `{ ok: true, data }` or `{ ok: false, error: { code, message, kind?, codes?, status? } }`
with the codes `forbidden-origin`, `unknown-operation`, `invalid-variables` and `request-failed`.

### Rendering content

This package is a transport, not a renderer: the page gets plain data (rich text as its stored XML, images as their
aliases) and renders it with the package of its UI framework, for example `RichText` and `ExpImage` of
[@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react), or `toHtml()` of
[@exponentialcms/richtext](https://github.com/se7enxweb/exponentialcms-richtext) (escaped HTML, unsafe link
addresses dropped) for a page without a framework.

## Configuration

The options in short; every option with its full description: [docs/configuration.md](docs/configuration.md).

| Function | Option | Type | Default |
|---|---|---|---|
| `exposeExponential` | `ipcMain` | `IpcMainLike` | (required) |
| `exposeExponential` | `client` | `Pick<ExponentialClient, 'request'>` | (required) |
| `exposeExponential` | `operations` | `Record<string, ExponentialOperation>` | (required) |
| `exposeExponential` | `allowedOrigins` | `string[]` | (required, at least one) |
| `exposeExponential` | `channel` | `string` | `'exponential'` (`DEFAULT_CHANNEL`) |
| `exposeExponential` | `maxVariablesBytes` | `number` | `65536` |
| `exposeExponential` | `maxDepth` | `number` | `32` |
| `ExponentialOperation` | `document` / `mutation` | `string` / `boolean` | (required) / `false` |
| `createKeyStore` | `safeStorage`, `readFile`, `writeFile`, `rename`, `stat`, `path` | Electron's `safeStorage`, `fs.promises` functions, `string` | (required) |
| `createKeyStore` | `chmod`, `unlink` | `fs.promises` functions | none |
| `createKeyStore` | `allowPlaintext` | `boolean` | `false` |
| `createKeyStore` | `checkMode` | `boolean` | `true`, except on Windows |
| `exponentialBridge` | `channel` | `string` | `'exponential'` |

## Errors

The package defines no error classes. The bridge answers a failed request with a plain object, never a thrown error;
setup mistakes throw at once in the main process. More: [docs/errors-and-retries.md](docs/errors-and-retries.md).

| Error | When | Where |
|---|---|---|
| `{ ok: false, error: { code: 'forbidden-origin' } }` | the sending frame's origin is not in `allowedOrigins`, or the frame is gone | the page (`run()` rejects) |
| `{ ok: false, error: { code: 'unknown-operation' } }` | the request names no operation, or one not in `operations` | the page |
| `{ ok: false, error: { code: 'invalid-variables' } }` | the variables are not plain JSON, too deep or too big | the page |
| `{ ok: false, error: { code: 'request-failed', kind, status?, codes? } }` | the client threw (network, HTTP, GraphQL, timeout) | the page |
| `TypeError` | `exposeExponential()` with a mutation not marked `mutation: true`, a bad origin, an empty `allowedOrigins`, an operation without a document | thrown at setup |
| `TypeError` | `assertPlainJson()` with a value that is not plain JSON or over the limits; `createKeyStore().set()` with a key that does not start with `expk_` | thrown in the main process |
| `Error` (`exponential: ...`) | `createKeyStore()`: no real encryption (unless `allowPlaintext`), a key file whose mode is not 0600, a key file that cannot be read or decrypted, `clear()` without `unlink` | thrown in the main process |

## Runtime compatibility

| Runtime | Supported | Tested in CI |
|---|---|---|
| Node.js 20, 22, 24 | yes | yes |
| Electron 28 and later (main process and preload) | yes | not tested in CI: the tests use stand-ins with Electron's shapes (`ipcMain`, `safeStorage`, `ipcRenderer`) |
| macOS, Windows | yes | not tested in CI: CI runs on Linux; the key store skips the mode check on Windows |
| Linux | yes | yes |
| ESM and CommonJS | both, typed | yes |
| Bun, Deno, browsers | not a target | no: Electron apps run on Node.js |
| Exponential | 6.0 or later, GraphQL API on | through the client's contract tests |

## Security

- The key never reaches a renderer: the client lives in the main process, and the bridge exposes one function.
- A renderer can only name an operation of your allow-list; it cannot send a GraphQL document. Mutations must be
  marked `mutation: true`, or `exposeExponential()` refuses to start.
- Variables must be plain JSON (no functions, class instances, accessors, `__proto__` keys), 64 KiB and 32 levels at
  most by default. Values reach the document only as GraphQL variables.
- The origin of `event.senderFrame.url` is checked against `allowedOrigins`, on every request: a window that navigated
  to another site is refused from then on, and a frame that is gone (`senderFrame` null) is refused too. Entries must
  be written exactly as origins (`https://app.example.com`, `app://bundle`, no path, no trailing slash, lower case);
  anything else throws at setup. Pages from files are allowed only with exactly `file://`, which allows every local
  file, so prefer a custom protocol (`app://bundle`). Pages from `about:` or `data:` are refused.
- Errors are plain objects: kind, status, GraphQL codes and a fixed message per kind. Only a GraphQL error carries the
  server's message, with anything that looks like a key or a bearer token removed. No stack traces, no headers, no
  proxy or network details.
- `createKeyStore()` refuses to write a key when `safeStorage` has no real encryption (`isEncryptionAvailable()` is
  false, or Linux uses the `basic_text` / `unknown` backend), unless you set `allowPlaintext: true`; it also refuses
  to read a plain-text key without it. It writes a new temporary file (flag `wx`, mode 0600), checks its mode, and
  renames it over the key file; it refuses a key file whose mode is not 0600 (not checked on Windows).

More in [docs/security.md](docs/security.md) and [docs/guide.md](docs/guide.md).

## Related packages

- [@exponentialcms/client](https://github.com/se7enxweb/exponentialcms-client): the GraphQL client the main process holds.
- [@exponentialcms/react](https://github.com/se7enxweb/exponentialcms-react): `RichText` and `ExpImage` for a React renderer.
- [@exponentialcms/richtext](https://github.com/se7enxweb/exponentialcms-richtext): rich text as escaped HTML, Markdown or text.
- [@exponentialcms/tauri](https://github.com/se7enxweb/exponentialcms-tauri): the same idea for Tauri apps.

## Documentation

Start at **[docs/README.md](docs/README.md)** (reading paths per audience). Highlights:
[getting started](docs/getting-started.md), [configuration](docs/configuration.md),
[API reference](docs/api-reference.md), [security](docs/security.md), [the IPC bridge](docs/ipc-bridge.md),
[origins](docs/origins.md), [the key store](docs/key-store.md), [offline](docs/offline.md),
[testing](docs/testing.md), [troubleshooting](docs/troubleshooting.md), and 9 runnable [examples](examples/README.md).

Exponential itself: [doc.exponential.earth](https://doc.exponential.earth/) and
[github.com/se7enxweb/exponential](https://github.com/se7enxweb/exponential).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The checks CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run docs:check && npm run examples
```

## License

Available under the MIT License, the GNU Lesser General Public License v2.1 or later, or the GNU General Public
License v2.0 or later, at your choice: `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`.

Copyright (c) 2026 7x (se7enx.com); Copyright (C) Exponential Foundation and 7x. See [LICENSING.md](LICENSING.md)
and the license texts [LICENSE-MIT](LICENSE-MIT), [LICENSE-LGPL-2.1-or-later](LICENSE-LGPL-2.1-or-later) and
[LICENSE-GPL-2.0-or-later](LICENSE-GPL-2.0-or-later).
