# @exponentialcms/electron

[Electron](https://www.electronjs.org) integration for the [Exponential CMS](https://github.com/se7enxweb/exponential):
the client, and with it the API key, stays in the main process. Renderers run named operations of an allow-list over
IPC and get plain data back; the key is stored on disk encrypted with Electron's `safeStorage`. TypeScript, ESM and
CommonJS, Node 20+, no runtime dependencies, and no dependency on `electron` itself (its objects are typed
structurally).

> Status: 1.0.0, not published yet. Peer: `@exponentialcms/client`.

```sh
npm install @exponentialcms/client @exponentialcms/electron
```

## Quick start

```ts
// main.ts (main process)
import { app, BrowserWindow, ipcMain, safeStorage } from 'electron';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apiKey, createClient } from '@exponentialcms/client';
import { createKeyStore, exposeExponential } from '@exponentialcms/electron/main';

app.whenReady().then(async () => {
  const keys = createKeyStore({ safeStorage, readFile, writeFile, chmod, path: join(app.getPath('userData'), 'exponential.key') });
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

  new BrowserWindow({ webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true } });
});
```

```js
// preload.cjs
const { contextBridge, ipcRenderer } = require('electron');
const { exponentialBridge } = require('@exponentialcms/electron/preload');
contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
```

```ts
// in the page
const { node } = await window.exponential.run('article', { id: 42 });
```

## API

| Export | What it does |
|---|---|
| `exposeExponential({ ipcMain, client, operations, allowedOrigins, channel?, maxVariablesBytes?, maxDepth? })` (`/main`) | registers `ipcMain.handle(channel)`; returns a function that removes it |
| `createKeyStore({ safeStorage, readFile, writeFile, chmod?, unlink?, path, allowPlaintext? })` (`/main`) | `{ get, set, clear }` for an API key encrypted with `safeStorage`, file mode 0600 |
| `originOf(url)` (`/main`) | `scheme://host[:port]` of an address (`file://` for files, `null` for `about:`, `data:`) |
| `assertPlainJson(value, { maxBytes?, maxDepth? })` (`/main`) | throws unless the value is plain JSON within the limits |
| `errorResult(error)` (`/main`) | the plain-object error answer of a failed request |
| `exponentialBridge(ipcRenderer, channel?)` (`/preload`) | `{ run(name, variables) }` for `contextBridge.exposeInMainWorld` |
| `DEFAULT_CHANNEL` | `'exponential'` |

The answer on the channel is `{ ok: true, data }` or `{ ok: false, error: { code, message, kind?, codes?, status? } }`
with the codes `forbidden-origin`, `unknown-operation`, `invalid-variables` and `request-failed`.

## Security

- The key never reaches a renderer: the client lives in the main process, and the bridge exposes one function.
- A renderer can only name an operation of your allow-list; it cannot send a GraphQL document. Mutations must be
  marked `mutation: true`, or `exposeExponential()` refuses to start.
- Variables must be plain JSON (no functions, class instances, accessors, `__proto__` keys), 64 KiB and 32 levels at
  most by default. Values reach the document only as GraphQL variables.
- The origin of `event.senderFrame.url` is checked against `allowedOrigins`. `file://` must be listed explicitly and
  allows every local file, so prefer a custom protocol (`app://bundle`). Pages from `about:` or `data:` are refused.
- Errors are plain objects: kind, status, GraphQL codes and a message with anything that looks like a key or a bearer
  token removed. No stack traces, no headers.
- `createKeyStore()` refuses to write a key when `safeStorage.isEncryptionAvailable()` is false, unless you set
  `allowPlaintext: true`; it also refuses to read a plain-text key without it.

More in [docs/guide.md](docs/guide.md).

## License

GNU General Public License v2.0 or (at your option) any later version. Copyright (C) Exponential Foundation and 7x.
