# Security

**What this is.** The threat model of an Electron app that shows Exponential content, what `@exponentialcms/electron`
does about each threat, and the Electron settings and habits that remain your job. **When to use it.** Before
shipping, and in every review of the main process, the preload or the allow-list.

Quick example, the secure baseline in one window:

```ts
import { BrowserWindow } from 'electron';

const win = new BrowserWindow({
  webPreferences: { preload: '/path/to/preload.js', contextIsolation: true, sandbox: true, nodeIntegration: false },
});
win.webContents.on('will-navigate', (event) => {
  if (!event.url.startsWith('app://bundle/')) event.preventDefault();
});
win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
```

## Threat model

Assume a renderer can be taken over: an XSS in your UI, rich text from the CMS rendered without sanitizing, a
compromised dependency of the page, a remote page loaded into a window by mistake. The main process is trusted.

| Threat | What the package does |
|---|---|
| the page steals the API key | the key never leaves the main process; the page has one function, `run()` |
| the page runs arbitrary GraphQL (read everything the key may, or write) | only named operations of the allow-list run; a document is never accepted from the page |
| a write hides in a list of reads | a mutation document without `mutation: true` stops `exposeExponential()` at setup |
| another site in a window (after navigation, in an iframe) calls the bridge | the sending frame's origin is checked on every request; a frame that is gone is refused |
| `file://` used for everything | entries must be exact; `file://` is allowed only exactly, and the docs steer to a custom protocol |
| prototype pollution or odd objects through IPC | variables must be plain JSON: no `__proto__`/`constructor`/`prototype` keys, no accessors, no class instances, limited size and depth |
| error messages leak internals or credentials | fixed messages per kind; GraphQL messages have `expk_...`, `Bearer` and `Basic` credentials redacted; no stack, no headers, no HTTP bodies |
| the key on disk is read by another program or user | encrypted with `safeStorage`; file mode 0600 checked on read and write; plain text only with `allowPlaintext` |
| Linux "encryption" with a built-in password | the `basic_text` and `unknown` backends count as no encryption |
| a torn key file after a crash, or a symlink planted at the key path | a new temporary file with flag `wx` (never an existing file or link), then an atomic rename |

## Your part

### Electron settings

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` (the defaults of current Electron: do not turn
  them off).
- Expose the bridge, never `ipcRenderer` itself, through `contextBridge`.
- Load your UI from a custom protocol (`app://bundle`) registered with `protocol.handle`, not from `file://`.
- Stop navigation you do not expect (`will-navigate`) and deny `window.open` (`setWindowOpenHandler`).
- A Content-Security-Policy for your pages; no remote scripts.
- Keep Electron current: Chromium security fixes ship with it.

### The allow-list

- Each operation is a capability. Keep reads narrow (the fields the UI needs) and give mutations their own names.
- Variables are values, not code: the page can choose `id: 1` or `id: 2`. If some ids must not be reachable, the key's
  owner must lack the policy, or the operation must not take the id as a variable.
- The key's owner should have only the policies the app needs: a reader app's key belongs to a user who can only
  read.

### The page

- Render rich text through an allow-list renderer (`@exponentialcms/richtext`), and escape every other string.
- Treat image and link addresses from the CMS as untrusted (`safeImageUrl`, `safeRedirectPath` of the client).

### Keys

- Never ship a personal key in the bundle (`.asar` files are easy to unpack). Let the user enter it; store it with the
  key store.
- `allowPlaintext: true` only after the user agreed, and say so in the UI.

### Updates and logs

- Do not log variables of mutations or the key. The main process's logs may be collected by crash reporters.

## Reporting a vulnerability

Privately to the maintainers (the repository's security policy, or info@se7enx.com), with the package version and,
for server findings, the request id.
