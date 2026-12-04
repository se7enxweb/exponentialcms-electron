# Troubleshooting

**What this is.** Symptoms, causes and fixes for the problems Electron apps hit with this package. **When to use it.**
Something fails and the message alone does not say why.

Quick example: log the origin the handler sees, once, with a handler of your own on a debug channel.

```ts
import { ipcMain } from 'electron';
import { originOf } from '@exponentialcms/electron/main';

ipcMain.handle('exponential-debug', (event) => {
  console.log('frame', event.senderFrame?.url, 'origin', originOf(event.senderFrame?.url ?? ''));
  return null;
});
```

| Symptom | Cause | Fix |
|---|---|---|
| every call gives `forbidden-origin` | the page's origin differs from `allowedOrigins` (dev server vs packaged app, `file://` vs `app://`) | log `event.senderFrame.url` (above); list both origins, the dev one only in development |
| `forbidden-origin` after navigating | the window left your origin | intended; stop unexpected navigation |
| `exposeExponential` throws "is not written as an origin" | a path, trailing slash, upper case or default port | write what the message suggests |
| `exposeExponential` throws "is a mutation" | the document starts with `mutation` | add `mutation: true` |
| `Attempted to register a second handler for 'exponential'` | exposed twice (hot reload, key change) | call the dispose function first |
| `No handler registered for 'exponential'` in the page | the page called before `exposeExponential()` ran, or after dispose, or the channels differ | expose before creating windows; use the same channel on both sides |
| `window.exponential` is undefined | the preload did not run or threw | check the preload path; in a sandbox, bundle the preload (a `require()` of a package fails there) |
| `Error: module not found: @exponentialcms/electron/preload` in the preload | sandboxed preload cannot `require()` packages | bundle it, or use the inline bridge |
| `unknown-operation` | a name not in `operations` (case-sensitive) | check the name |
| `invalid-variables: ... not a plain object` | a `Date`, `Map` or class instance | send ISO strings, arrays, plain objects |
| `invalid-variables: ... bytes, more than 65536` | large variables | raise `maxVariablesBytes` for that app, or send less |
| `request-failed: The site cannot be reached` | offline, DNS, proxy, TLS | see [offline.md](offline.md); behind a corporate proxy, Node's `fetch` may need its own proxy settings |
| `request-failed` with status 401 | the key is wrong or revoked | enter a new key |
| `request-failed`, codes `FORBIDDEN` on a mutation | the key lacks `graphql:write`, or the owner the policy | fix the key or the role |
| `keys.set()`: "no real encryption is available" | Linux without a keyring (`basic_text`) | install/unlock a keyring, or `allowPlaintext: true` with the user's consent |
| `keys.get()`: "encryption is not available in this session" | called before `app.whenReady()`, or the keyring is locked | call after `whenReady()` |
| `keys.get()`: "has mode 0644, not 0600" | the file's mode was changed (a backup restore, a sync tool) | `chmod 600` the file, or `set()` the key again |
| `keys.get()`: "plain-text key and allowPlaintext is not set" | a key stored in clear earlier | set `allowPlaintext`, or store it again on a system with a keyring |
| `keys.clear()`: "needs the unlink option" | `unlink` not passed | pass `unlink` from `node:fs/promises` |
