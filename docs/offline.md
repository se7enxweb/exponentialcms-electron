# Offline behaviour

**What this is.** What happens when the computer has no network or the site is down, what the page receives, and
how to keep the app useful offline. **When to use it.** Any desktop app: laptops go offline.

Quick example, in the page:

```ts
try {
  await window.exponential.run('article', { id: 42 });
} catch (error) {
  if (/^request-failed: (The site cannot be reached|The request timed out)$/.test((error as Error).message)) {
    // show the offline state, and the last copy you kept
  }
}
```

## What happens, step by step

1. The page calls `run()`; the handler checks origin, name and variables (these never need the network).
2. The client sends the request. Without a network, `fetch` rejects: `kind: 'network'`.
3. For a query, the client retries with backoff (3 attempts by default), then gives up. A mutation is not retried.
4. The page gets `request-failed: The site cannot be reached` (or `The request timed out`).

The package keeps **no** offline copy and queues **no** mutations.

## Make it fail fast

The client's defaults suit servers (30 s per attempt, 3 attempts). For a desktop UI:

```ts
import { createClient } from '@exponentialcms/client';

const desktop = createClient({ url: 'https://www.example.com', timeoutMs: 8_000, retry: { attempts: 2, baseDelayMs: 250, maxDelayMs: 2_000 } });
```

## Know when the network changes

Electron's `net.isOnline()` (main process) and the page's `navigator.onLine` with the `online`/`offline` events tell
you about the computer's network, not about the site. Treat them as hints; the request's result is the truth.

## Keep a copy

Keep the last good answers in the main process (memory, or a file under `app.getPath('userData')`) and answer from
them when the request fails. See [caching.md](caching.md) for a handler with a tag cache; add a fallback:

```ts
import { createClient, ExponentialError } from '@exponentialcms/client';

const site = createClient({ url: 'https://www.example.com', timeoutMs: 8_000 });
const lastGood = new Map<string, unknown>();

async function readWithFallback(key: string, document: string, variables: Record<string, unknown>): Promise<{ data: unknown; stale: boolean }> {
  try {
    const data = await site.request(document, variables);
    lastGood.set(key, data);
    return { data, stale: false };
  } catch (error) {
    if (error instanceof ExponentialError && (error.kind === 'network' || error.kind === 'timeout') && lastGood.has(key)) {
      return { data: lastGood.get(key), stale: true };
    }
    throw error;
  }
}
```

A disk copy holds content of the key owner's rights: clear it when the key changes.

## Edits while offline

Mutations fail offline and are not retried. If the app lets users edit offline, keep their changes in your own queue
and send them as mutations when the site answers again; check for conflicts (another editor may have published a
newer version), for example by reading the content's `modified` before sending.

## Subscriptions and offline

A subscription (main process) reconnects with backoff and resumes with `Last-Event-ID`; after a long offline period
the journal may have rotated, so refresh what the app shows when it comes back.
