# Getting started

**What this is.** A guided first hour with `@exponentialcms/electron`: an Electron app whose windows show Exponential
content, with the client and its API key kept in the main process. **When to use it.** You are building a desktop app
with Electron and want content from an Exponential site in it, read-only or with editing.

Quick example, the three parts in one view:

```ts
// main.ts (main process)
import { app, ipcMain } from 'electron';
import { createClient } from '@exponentialcms/client';
import { exposeExponential } from '@exponentialcms/electron/main';

await app.whenReady();
exposeExponential({
  ipcMain,
  client: createClient({ url: 'https://www.example.com', siteaccess: 'site' }),
  allowedOrigins: ['app://bundle'],
  operations: { article: { document: 'query ($id: Int) { node(id: $id) { name } }' } },
});
```

```ts
// preload.ts (bundled into the preload script)
import { contextBridge, ipcRenderer } from 'electron';
import { exponentialBridge } from '@exponentialcms/electron/preload';

contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
```

```ts
// page.ts (the renderer)
const { node } = await window.exponential.run<{ node: { name: string } | null }>('article', { id: 42 });
document.title = node?.name ?? 'Not found';
```

## The idea in one paragraph

Everything a renderer can reach, a script injected into that renderer can reach too. So the client, and with it the
API key, lives in the **main process**. The page gets one function, `run(name, variables)`, that can only run the
GraphQL operations you listed by name (the **allow-list**), only from the pages you allowed (**origins**), with
variables that must be plain JSON. The key is stored on disk encrypted with Electron's `safeStorage`.

```text
 page (renderer)            preload                     main process                 Exponential
 window.exponential.run ──> ipcRenderer.invoke ──IPC──> exposeExponential handler ──> client.request ──> /api/graphql
        <── data or Error ────────────────────────────── { ok, data | error } <──────── answer
```

## Before you start

| You need | Why |
|---|---|
| Electron 28 or later | the peer range of this package |
| Node.js 20 or later for your tooling | the package's build target |
| an Exponential 6 site with the GraphQL API on | `/api/graphql` |
| (optional) a personal API key with `graphql:read` (and `graphql:write` to edit) | protected content and mutations |
| a bundler for the preload (esbuild, Vite, webpack, Electron Forge's) | a sandboxed preload cannot `require()` packages |

## Step 1: install

```bash
npm install @exponentialcms/client @exponentialcms/electron
```

`electron` is an optional peer: this package never imports it (Electron's objects are typed structurally), so it
works with whatever Electron your app has. See [installation.md](installation.md).

## Step 2: the main process

```ts
// main.ts
import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import { createClient } from '@exponentialcms/client';
import { exposeExponential } from '@exponentialcms/electron/main';

await app.whenReady();

const client = createClient({ url: 'https://www.example.com', siteaccess: 'site' });
const dispose = exposeExponential({
  ipcMain,
  client,
  allowedOrigins: ['app://bundle'],
  operations: {
    article: { document: 'query ($id: Int) { node(id: $id) { name ... on ng_article { intro { html } } } }' },
    latest: { document: 'query ($parent: Int!) { children(parentId: $parent, first: 10, sortField: PUBLISHED, sortOrder: DESC) { nodes { id name } } }' },
  },
});
app.on('will-quit', dispose);

const win = new BrowserWindow({
  webPreferences: { preload: fileURLToPath(new URL('preload.js', import.meta.url)), contextIsolation: true, sandbox: true },
});
await win.loadURL('app://bundle/index.html');
```

- `allowedOrigins` names the pages that may ask. Load your UI from a custom protocol (`app://bundle`) rather than
  `file://`: see [origins.md](origins.md).
- `operations` is the allow-list. The page names an operation; it can never send a document of its own.

## Step 3: the preload

```ts
// preload.ts: bundle it, so the package is inlined
import { contextBridge, ipcRenderer } from 'electron';
import { exponentialBridge } from '@exponentialcms/electron/preload';

contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
```

No bundler? The README shows the bridge written inline in ten lines of plain JavaScript; it behaves the same.

## Step 4: the page

```ts
// page.ts
interface Latest { children: { nodes: { id: number; name: string }[] } }

try {
  const latest = await window.exponential.run<Latest>('latest', { parent: 2 });
  for (const item of latest.children.nodes) console.log(item.id, item.name);
} catch (error) {
  // "request-failed: The site cannot be reached", "unknown-operation: This operation is not allowed" ...
  console.error((error as Error).message);
}
```

Give the page the type of the bridge once (see [ipc-bridge.md](ipc-bridge.md#typing-window-exponential)).

## Step 5: sign in with a key (optional)

```ts
import { app, ipcMain, safeStorage } from 'electron';
import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apiKey, createClient } from '@exponentialcms/client';
import { createKeyStore, exposeExponential } from '@exponentialcms/electron/main';

await app.whenReady(); // safeStorage works only after this
const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink,
                              path: join(app.getPath('userData'), 'exponential.key') });
const key = await keys.get();
const signedIn = createClient({ url: 'https://www.example.com', ...(key ? { auth: apiKey(key) } : {}) });
exposeExponential({ ipcMain, client: signedIn, allowedOrigins: ['app://bundle'], operations: {} });
```

Details: [key-store.md](key-store.md) and [authentication.md](authentication.md).

## Step 6: editing (optional)

Mutations are operations too, marked `mutation: true`:

```ts
import type { ExponentialOperation } from '@exponentialcms/electron/main';

const rename: ExponentialOperation = {
  document: 'mutation ($id: Int!, $name: String!) { updateContent(id: $id, fields: [{ identifier: "name", value: $name }]) { status } }',
  mutation: true,
};
```

The key needs `graphql:write`, and its owner the policies to edit.

## Where next

| You want to | Read |
|---|---|
| every option | [configuration.md](configuration.md) |
| understand the security model | [security.md](security.md) |
| the IPC bridge in depth | [ipc-bridge.md](ipc-bridge.md) |
| which pages may ask | [origins.md](origins.md) |
| store the key | [key-store.md](key-store.md) |
| work without a network | [offline.md](offline.md) |
| test without Electron | [testing.md](testing.md) |
| copy-paste programs | [examples/](../examples/README.md) |
