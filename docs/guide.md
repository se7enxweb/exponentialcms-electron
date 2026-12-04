# Guide: Exponential in an Electron app

**What this is.** A one-page tour of the package: why the key stays in the main process, the set-up in four steps,
origins, calling from the page, storing the key. **When to use it.** For an overview; every topic has its own page
under [docs/](README.md).

Quick example, the page's side:

```ts
const data = await window.exponential.run<{ node: { name: string } | null }>('article', { id: 42 });
```

## Why the key stays in the main process

Everything a renderer can reach, a script injected into that renderer can reach too: a page that loads a remote
image, an XSS in your own UI, a dependency with a bad update. An API key in a renderer is therefore a key that can
leak. This package keeps the client and the key in the main process and gives the page one function, `run(name,
variables)`, which can only run the operations you listed.

## Setup

1. Make the client in the main process. Anonymous reads need no key; a key is needed for protected content and for
   mutations (`graphql:read`, and `graphql:write` for mutations).
2. List the operations the UI needs, by name:

   ```ts
   const operations = {
     article: { document: 'query ($id: Int) { node(id: $id) { name body { xml } } }' },
     children: { document: 'query ($parentId: Int!, $first: Int) { children(parentId: $parentId, first: $first) { nodes { id name } } }' },
     hide: { document: 'mutation ($nodeId: Int!) { hideContent(nodeId: $nodeId) { status } }', mutation: true },
   };
   ```

   The query builders of `@exponentialcms/query` produce documents you can put here (`nodeQuery(...).document`).
3. Expose them:

   ```ts
   import { app, ipcMain } from 'electron';
   import { exposeExponential, type ExponentialOperation } from '@exponentialcms/electron/main';

   declare const operations: Record<string, ExponentialOperation>; // the list of step 2
   const dispose = exposeExponential({ ipcMain, client, operations, allowedOrigins: ['app://bundle'] });
   app.on('will-quit', dispose);
   ```

4. In the preload script, hand the bridge to the page:

   ```js
   contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
   ```

   A sandboxed preload (`sandbox: true`, the default since Electron 20) can `require()` only `electron` and a few
   built-ins, not packages from `node_modules`. Bundle the preload (esbuild, Vite, webpack) so this package is inlined,
   or write the bridge inline: the README shows the ten lines it takes. Without the sandbox, `require` loads the
   CommonJS build directly.

## Origins

`allowedOrigins` lists the pages that may ask:

| Page loaded from | Write |
|---|---|
| your dev server `http://localhost:5173` | `http://localhost:5173` (only in development) |
| a custom protocol `app://bundle/index.html` | `app://bundle` |
| a file `file:///.../index.html` | `file://` (allows every local file) |

Write each entry exactly as an origin: lower case, no path, no trailing slash, no default port. `exposeExponential()`
throws on anything else, and on any `file:` entry other than exactly `file://`.

The check reads `event.senderFrame.url` on every request, so it follows navigation: once a window navigated to a site
that is not listed, its requests are refused, and a request from a frame that is already gone (`senderFrame` is null)
is refused as well. An `about:blank` frame or a `data:` page gets `forbidden-origin`. Register a custom protocol with
`protocol.handle` and load your UI from it: that is narrower than `file://`. Also stop unexpected navigation
(`will-navigate`, `setWindowOpenHandler`); the origin check is a second line, not the only one.

## Calling from the page

```ts
declare global {
  interface Window { exponential: import('@exponentialcms/electron/preload').ExponentialBridge }
}

try {
  const data = await window.exponential.run<{ node: { name: string } | null }>('article', { id: 42 });
} catch (error) {
  // "request-failed: The site cannot be reached", "unknown-operation: This operation is not allowed" ...
}
```

Errors cross the context bridge as plain `Error` objects, so the code is the start of the message.

## Storing the key

```ts
import { app, safeStorage } from 'electron';
import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKeyStore } from '@exponentialcms/electron/main';

await app.whenReady();                    // safeStorage works only after this
const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink, path: join(app.getPath('userData'), 'exponential.key') });
await keys.set(keyFromYourSettingsDialog); // encrypted, mode 0600, replaced in one step
const key = await keys.get();             // null when none is stored
await keys.clear();                       // needs unlink
```

`safeStorage` uses the macOS keychain, DPAPI on Windows, and the secret service (kwallet, gnome-keyring) on Linux. On
a Linux session without one, `isEncryptionAvailable()` is false, or Electron falls back to the `basic_text` backend
(a password built into Chromium, which is no protection); the store treats both as no encryption and refuses to write
(it reads `getSelectedStorageBackend()` when your Electron has it). If you accept a plain-text key on disk there, pass
`allowPlaintext: true`; the file still gets mode 0600.

`set()` writes a new temporary file next to the key file (flag `wx`, so never an existing file or a link), sets and
checks mode 0600, and renames it over the key file, so a crash never leaves half a key. `get()` refuses a key file
whose mode is not 0600. Modes are not checked on Windows (`checkMode: false` there by default).

After a key changes, make a new client (`client.with({ auth: apiKey(newKey) })`) and expose it again (call the
`dispose` function first).

## Revalidation

A desktop app usually reads live. When you keep answers in a local cache, store `result.cacheTags` (use
`client.execute()` in an operation handler of your own) and drop entries when the site's webhook, or a server you run,
tells the app which tags changed (`tagsForEvent()` of the client).

## Troubleshooting

- `forbidden-origin` for every call: print `event.senderFrame.url` in a handler of your own; a dev server and a packaged
  app have different origins.
- `unknown-operation`: the name is not a key of `operations` (names are case-sensitive).
- `invalid-variables`: a `Date`, a `Map` or a class instance crossed the bridge; send strings and numbers.
- `exposeExponential` throws "is a mutation": add `mutation: true` to that operation.
- `Error: Attempted to register a second handler`: call the dispose function before exposing again.
