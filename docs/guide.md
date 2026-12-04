# Guide: Exponential in an Electron app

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
     hide: { document: 'mutation ($id: Int!) { hideLocation(id: $id) { id } }', mutation: true },
   };
   ```

   The query builders of `@exponentialcms/query` produce documents you can put here (`nodeQuery(...).document`).
3. Expose them:

   ```ts
   const dispose = exposeExponential({ ipcMain, client, operations, allowedOrigins: ['app://bundle'] });
   app.on('will-quit', dispose);
   ```

4. In the preload script, hand the bridge to the page:

   ```js
   contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
   ```

   Preload scripts of sandboxed renderers are CommonJS, so `require('@exponentialcms/electron/preload')` loads the
   CommonJS build. A bundler can use the ES module build instead.

## Origins

`allowedOrigins` lists the pages that may ask:

| Page loaded from | Write |
|---|---|
| your dev server `http://localhost:5173` | `http://localhost:5173` (only in development) |
| a custom protocol `app://bundle/index.html` | `app://bundle` |
| a file `file:///.../index.html` | `file://` (allows every local file) |

A window that navigated to another site, an `about:blank` frame or a `data:` page gets `forbidden-origin`. Register a
custom protocol with `protocol.handle` and load your UI from it: that is narrower than `file://`.

## Calling from the page

```ts
declare global {
  interface Window { exponential: import('@exponentialcms/electron/preload').ExponentialBridge }
}

try {
  const data = await window.exponential.run<{ node: { name: string } | null }>('article', { id: 42 });
} catch (error) {
  // "request-failed: HTTP 502", "unknown-operation: This operation is not allowed" ...
}
```

Errors cross the context bridge as plain `Error` objects, so the code is the start of the message.

## Storing the key

```ts
const keys = createKeyStore({ safeStorage, readFile, writeFile, chmod, unlink, path: join(app.getPath('userData'), 'exponential.key') });
await keys.set(keyFromYourSettingsDialog); // encrypted, mode 0600
const key = await keys.get();             // null when none is stored
await keys.clear();                       // needs unlink
```

`safeStorage` uses the macOS keychain, DPAPI on Windows, and the secret service (kwallet, gnome-keyring) on Linux. On
a Linux session without one, `isEncryptionAvailable()` is false and the store refuses to write. If you accept a
plain-text key on disk there, pass `allowPlaintext: true`; the file still gets mode 0600.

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
