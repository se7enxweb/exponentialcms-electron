# FAQ

**What this is.** Short answers to common questions. **When to use it.** Before opening an issue.

Quick example: *Can the page still use `fetch` for the site directly?* It can, anonymously, if the site allows its
origin (CORS); but then nothing of this package's protection applies. Prefer the bridge:

```ts
const data = await window.exponential.run('article', { id: 42 });
```

**Why not just call the client in the renderer?** The renderer would need the key, and anything injected into the
page could read it.

**Does it need Electron as a dependency?** No. The objects are typed structurally; `electron` is an optional peer.

**Which Electron versions?** 28 and later (the peer range). `getSelectedStorageBackend()` is used where it exists
(Linux, Electron 25+).

**Can the page send its own GraphQL?** No. It names operations of the allow-list. That is the point.

**Can I build operations from `@exponentialcms/query`?** Yes: take the builder's `.document` when you define the
allow-list in the main process.

**Does it cache?** No. See [caching.md](caching.md).

**Does it work offline?** It fails fast and clearly; keeping copies is yours to add. See [offline.md](offline.md).

**Where is the key stored?** In the file you name, encrypted with `safeStorage` (keychain, DPAPI, secret service).

**Is a Windows key file protected by mode 0600?** Windows ignores modes; the protection there is DPAPI (per user) and
the user profile's ACLs. `checkMode` is off on Windows by default.

**Can I use a custom protocol other than `app://`?** Any scheme with a host: `myapp://ui` gives the origin
`myapp://ui`.

**Can two windows use different allow-lists?** Use two channels with two `exposeExponential()` calls and different
`allowedOrigins`, and two preloads.

**Why do errors in the page lose `kind` and `codes`?** An `Error` crossing `contextBridge` keeps only its message. Use
a preload function that returns the raw result (see [errors-and-retries.md](errors-and-retries.md)).

**Subscriptions in the page?** Run them in the main process and forward events with `webContents.send()` to windows
of allowed origins.

**License?** MIT, GNU LGPL v2.1 or later, or GNU GPL v2.0 or later, at your choice (see [LICENSING.md](../LICENSING.md)).
