# Errors and retries

**What this is.** Every way a request from a page can fail, what the page receives in each case, what is retried, and
how to show errors to users. **When to use it.** Writing the page's error handling, or reading an error a user
reported.

Quick example, in the page:

```ts
try {
  await window.exponential.run('article', { id: 42 });
} catch (error) {
  const [code] = (error as Error).message.split(':', 1); // 'forbidden-origin', 'unknown-operation', 'invalid-variables', 'request-failed'
  console.warn(code);
}
```

## Two layers

| Layer | Who decides | What the page sees |
|---|---|---|
| the bridge's own checks | `exposeExponential()` in the main process | `forbidden-origin`, `unknown-operation`, `invalid-variables` |
| the request to the site | the client (and the site) | `request-failed`, with a `kind`, a `status` and GraphQL `codes` on the raw answer |

## Codes (`ExponentialBridgeErrorCode`)

| Code | When | Reaches the site? | Message |
|---|---|---|---|
| `forbidden-origin` | the sending frame's origin is not in `allowedOrigins`, or the frame is gone | no | This page may not ask for Exponential content |
| `unknown-operation` | the request is not an object, has no name, or the name is not in `operations` | no | The request names no operation / This operation is not allowed |
| `invalid-variables` | the variables are not an object, not plain JSON, too deep or too big | no | The variables are not an object / The variables are not plain JSON: <reason> |
| `request-failed` | the client threw | yes | see below |

## `request-failed` in detail

`errorResult()` builds the answer from what the client threw:

| Client error `kind` | `status` | `codes` | Message |
|---|---|---|---|
| `graphql` | the HTTP status | the server's `extensions.code` of each error | the server's message, credentials redacted, at most 1000 characters |
| `http` | e.g. 502 | | The site answered with an error |
| `rate-limited` | 429 | | Too many requests; try again later |
| `shield-challenge` | 429 | | The site asked for a challenge this app cannot answer |
| `network` | | | The site cannot be reached |
| `timeout` | | | The request timed out |
| `aborted` | | | The request was aborted |
| `invalid-response` | the status | | The site sent an answer that cannot be read |
| anything else | | | The request failed |

The body of an HTTP error, a proxy's page, a network error's details (addresses, ports, host names) and stack traces
never reach the renderer.

## What the page receives

Through the bridge, the page gets an `Error` whose message is `<code>: <message>`. The raw channel answer also has
`kind`, `status` and `codes`, but the bridge drops them: an `Error` crossing `contextBridge` keeps only its message.

If the page needs the GraphQL codes (to tell `FORBIDDEN` from `NOT_FOUND`), wrap the raw channel in your own preload
function that returns the result object instead of throwing:

```ts
// preload.ts
import { contextBridge, ipcRenderer } from 'electron';
import type { ExponentialBridgeResult } from '@exponentialcms/electron/main';

contextBridge.exposeInMainWorld('exponentialResult', {
  run: (name: string, variables: Record<string, unknown> = {}) =>
    ipcRenderer.invoke('exponential', { name, variables }) as Promise<ExponentialBridgeResult>,
});
```

## Retries

The bridge never retries; the client does, for **queries**: network errors, timeouts, 502/503/504 and short rate
limits, with backoff (3 attempts by default). Mutations (`mutation: true`) are sent once. Configure it on the client:

```ts
import { createClient } from '@exponentialcms/client';

const desktop = createClient({ url: 'https://www.example.com', timeoutMs: 10_000, retry: { attempts: 2, baseDelayMs: 300 } });
```

A page waits for all attempts. With the defaults a failing query can take about `3 x 30 s`; a desktop app usually
wants `timeoutMs: 10_000`.

## Errors at setup

`exposeExponential()` and `createKeyStore().set()` throw in the main process, at start-up or when the user saves a
key. See [configuration.md](configuration.md#exposeexponentialoptions-exposeexponentialoptions) and
[key-store.md](key-store.md#errors).

## Showing errors to users

| Code / kind | Say |
|---|---|
| `forbidden-origin`, `unknown-operation`, `invalid-variables` | a bug in the app: log it, show "Something went wrong" |
| `network`, `timeout` | "You appear to be offline" (see [offline.md](offline.md)) |
| `rate-limited` | "Too many requests, try again in a minute" |
| `graphql` with `FORBIDDEN` | "Your key may not do this" |
| `http` 401 | "Your key was not accepted: enter it again" |
