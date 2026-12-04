# The IPC bridge (deep dive)

**What this is.** Exactly what happens between `window.exponential.run()` in the page and the answer: the request
shape, every check of the handler in order, the answer shape, and how to type and extend the bridge. **When to use
it.** Reviewing the security of an app, writing a preload of your own, or debugging a refusal.

Quick example, the raw channel as the bridge uses it:

```ts
import { ipcRenderer } from 'electron';
import type { ExponentialBridgeResult } from '@exponentialcms/electron/main';

const answer = (await ipcRenderer.invoke('exponential', { name: 'article', variables: { id: 42 } })) as ExponentialBridgeResult;
if (answer.ok) console.log(answer.data); else console.warn(answer.error.code, answer.error.kind, answer.error.codes);
```

## The request

`ipcRenderer.invoke(channel, { name, variables })`. Electron copies it with the structured clone algorithm, so it
arrives as data (no functions, no prototypes); the handler still checks everything, because a compromised page can
call the channel without the bridge.

## The handler's checks, in order

1. **Origin.** `originOf(event.senderFrame.url)` must be in `allowedOrigins`. A missing frame, an unparseable URL,
   `about:`, `data:`, `blob:` give `forbidden-origin`.
2. **Request shape.** The request must be an object: else `unknown-operation` ("The request names no operation").
3. **Name.** `request.name` must be a string that is a key of `operations`: else `unknown-operation`.
4. **Variables shape.** `request.variables` (default `{}`) must be a plain object, not an array or `null`: else
   `invalid-variables` ("The variables are not an object").
5. **Variables content.** `assertPlainJson(variables, { maxBytes, maxDepth })`: else `invalid-variables` with the
   reason.
6. **Request.** `client.request(document, variables, { mutation })`. A throw becomes `errorResult(error)`.
7. **Answer.** `{ ok: true, data }`.

Steps 1 to 5 never reach the site.

## The answer (`ExponentialBridgeResult`)

```ts
import type { ExponentialBridgeResult } from '@exponentialcms/electron/main';

const ok: ExponentialBridgeResult<{ node: { name: string } }> = { ok: true, data: { node: { name: 'Home' } } };
const failed: ExponentialBridgeResult = {
  ok: false,
  error: { code: 'request-failed', message: 'The site cannot be reached', kind: 'network' },
};
```

| Field | Present | |
|---|---|---|
| `error.code` | always | `forbidden-origin`, `unknown-operation`, `invalid-variables`, `request-failed` |
| `error.message` | always | fixed text, or the server's GraphQL message redacted |
| `error.kind` | `request-failed` from a client error | `graphql`, `http`, `network` ... |
| `error.status` | when there was an HTTP answer | |
| `error.codes` | `kind` `graphql` | the server's codes (`FORBIDDEN`, `NOT_FOUND`, `UNKNOWN` when missing) |

## The bridge (`exponentialBridge`)

`run(name, variables = {})`:

- throws `TypeError` before sending when `name` is empty or not a string;
- resolves with `data` when the answer has `ok: true` (data may be `null`);
- otherwise rejects with `Error('<code>: <message>')`, falling back to `request-failed` and `The request failed`
  for an answer it cannot read.

## Typing `window.exponential`

Declare it once in the page's code:

```ts
import type { ExponentialBridge } from '@exponentialcms/electron/preload';

declare global {
  interface Window {
    exponential: ExponentialBridge;
  }
}

export async function title(id: number): Promise<string> {
  const data = await window.exponential.run<{ node: { name: string } | null }>('article', { id });
  return data.node?.name ?? '';
}
```

`run<T>()` trusts you about `T`; generated types (`@exponentialcms/codegen`) keep it honest.

## Writing the bridge inline

The README's inline bridge is the same logic in plain JavaScript, for a sandboxed preload without a bundler. If you
change one, keep them equal: the same channel, `{ name, variables }`, the same error message format.

## Extending

- **Typed operations:** wrap `run()` in the page with one function per operation name.
- **Results instead of throws:** a preload function returning `ipcRenderer.invoke(...)` directly (see
  [errors-and-retries.md](errors-and-retries.md)).
- **Events from the main process:** `webContents.send(channel, data)` to windows you trust, and
  `ipcRenderer.on(channel, ...)` wrapped in the preload (never expose `ipcRenderer.on` itself).
