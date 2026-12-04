# Origins (deep dive)

**What this is.** How `@exponentialcms/electron` decides which pages may call the bridge: `originOf()`, the rules for
`allowedOrigins`, custom protocols, `file://`, dev servers, iframes and navigation. **When to use it.** Setting up
windows and protocols, or debugging `forbidden-origin`.

Quick example:

```ts
import { originOf } from '@exponentialcms/electron/main';

originOf('app://bundle/index.html');   // 'app://bundle'
originOf('http://localhost:5173/');    // 'http://localhost:5173'
originOf('file:///opt/app/index.html'); // 'file://'
```

## `originOf()`

| Address | Result | Why |
|---|---|---|
| `https://app.example.com:8443/x?y` | `https://app.example.com:8443` | the URL origin |
| `https://app.example.com:443/` | `https://app.example.com` | default port dropped |
| `app://Bundle/index.html` | `app://bundle` | any scheme with a host: `scheme://host[:port]`, host lower-cased |
| `file:///C:/app/index.html` | `file://` | every file is one origin |
| `about:blank`, `data:...`, `blob:...`, `javascript:...` | `null` | no origin |
| `app:relative` (no host), garbage | `null` | |

Node's `URL` gives `"null"` as the origin of `app://` and `file://` addresses, so this function computes its own.

## Rules for `allowedOrigins`

Every entry must equal `originOf(entry)`, or `exposeExponential()` throws:

| Entry | Accepted? |
|---|---|
| `app://bundle` | yes |
| `app://bundle/` | no: write `app://bundle` |
| `APP://bundle` | no: write `app://bundle` |
| `https://app.example.com:443` | no: write `https://app.example.com` |
| `https://app.example.com/index.html` | no |
| `file://` | yes, and only exactly this for files |
| `file:///opt/app` | no: files cannot be narrowed |
| `about:blank` | no |

The strictness is deliberate: an entry that silently meant something else would allow pages you did not intend.

## Prefer a custom protocol

```ts
import { app, net, protocol } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
await app.whenReady();
const root = join(app.getAppPath(), 'ui');
protocol.handle('app', (request) => {
  const path = decodeURIComponent(new URL(request.url).pathname);
  const file = join(root, path);
  if (!file.startsWith(root)) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString());
});
```

`app://bundle` then names your UI and nothing else; `file://` would also allow any HTML file on the disk that a window
ends up loading.

## Dev servers

In development the UI comes from `http://localhost:5173`; in production from `app://bundle`. List the dev origin only
in development:

```ts
import { app } from 'electron';

const allowedOrigins = app.isPackaged ? ['app://bundle'] : ['app://bundle', 'http://localhost:5173'];
```

## Navigation and iframes

The check reads the **sending frame** on every request:

- a window that navigated to another site is refused from then on;
- an iframe of another origin inside your page is refused (its frame URL is its own);
- a frame that was removed before the request arrived (`senderFrame` is `null`) is refused.

Still stop navigation you do not expect (`will-navigate`, `setWindowOpenHandler`): the origin check is the second line.
