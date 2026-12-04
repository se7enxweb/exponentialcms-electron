# Caching

**What this is.** What `@exponentialcms/electron` caches (nothing), what the client and the site do, and how to add a
cache of your own in the main process that is purged by cache tags. **When to use it.** The app asks for the same
content often, or should show something while offline.

Quick example: the bridge answers from the site every time; a cache, if you want one, lives in the main process.

```ts
import { createClient } from '@exponentialcms/client';

const cached = new Map<string, { data: unknown; tags: string[] }>();
const site = createClient({ url: 'https://www.example.com' });

async function article(id: number): Promise<unknown> {
  const key = `article:${id}`;
  const hit = cached.get(key);
  if (hit) return hit.data;
  const result = await site.execute('query ($id: Int) { node(id: $id) { name } }', { id });
  cached.set(key, { data: result.data, tags: result.cacheTags });
  return result.data;
}
```

## What exists out of the box

| Layer | Caches? |
|---|---|
| `exposeExponential()` | no: every `run()` is a request through the client |
| `@exponentialcms/client` | no: it returns `cacheTags` so you can cache |
| the site | its response cache keeps answers of **persisted** queries (about 1 ms on a hit) |
| Chromium's HTTP cache | not involved: requests go from the main process with Node's `fetch` |

## Why the bridge does not cache

The operations use `client.request()`, which returns data only. A cache needs the answer's cache tags to be purged
correctly, and it holds content the user may read; both belong in the main process, under your control.

## A tag cache in the main process

Register your own IPC handler next to (or instead of) an operation, using `client.execute()`:

```ts
import { ipcMain } from 'electron';
import { createClient, tagsForEvent, type EventIds } from '@exponentialcms/client';
import { originOf } from '@exponentialcms/electron/main';

const site = createClient({ url: 'https://www.example.com' });
const store = new Map<string, { data: unknown; tags: Set<string> }>();

ipcMain.handle('exponential-cached', async (event, request: unknown) => {
  if (originOf(event.senderFrame?.url ?? '') !== 'app://bundle') return { ok: false };
  const id = Number((request as { id?: unknown } | null)?.id);
  if (!Number.isInteger(id)) return { ok: false };
  const key = `article:${id}`;
  const hit = store.get(key);
  if (hit) return { ok: true, data: hit.data };
  const result = await site.execute('query ($id: Int) { node(id: $id) { name } }', { id });
  store.set(key, { data: result.data, tags: new Set(result.cacheTags) });
  return { ok: true, data: result.data };
});

// purge by event (from a subscription, see below)
function purge(event: EventIds & { event?: string }): void {
  const tags = tagsForEvent(event);
  for (const [key, entry] of store) if (tags.some((t) => entry.tags.has(t))) store.delete(key);
}
```

Keep the same rules as `exposeExponential()`: check the origin, accept only plain values, never pass a document from
the page.

## Hearing about changes

A desktop app has no public URL for webhooks. Use a **subscription** from the main process (with a key; anonymous
subscriptions are off by default on the site):

```ts
import { apiKey, createClient, type ContentEvent } from '@exponentialcms/client';

declare const key: string;
declare function purgeByEvent(event: ContentEvent): void;
const live = createClient({ url: 'https://www.example.com', auth: apiKey(key) });
const controller = new AbortController();
void (async () => {
  for await (const message of live.subscribe<{ contentEvents: ContentEvent }>(
    'subscription { contentEvents { id event objectId nodeIds mainNodeId parentNodeIds oldParentNodeId newParentNodeId time } }',
    undefined,
    { signal: controller.signal },
  )) {
    purgeByEvent(message.data.contentEvents);
  }
})();
```

Abort the controller on `app.on('will-quit')`.

## Persisted queries

For read-heavy apps, persist the queries on the site and call them with `client.persisted()` in your own handler:
the site answers from its response cache. `exposeExponential()` operations send the document text, which the site
does not cache.

## Cache on disk

A disk cache holds content of the user's rights on their machine. Store it under `app.getPath('userData')`, never in
a shared folder, and clear it when the key changes (another user's rights).
