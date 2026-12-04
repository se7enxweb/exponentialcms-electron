# Performance

**What this is.** What a call through the bridge costs, where the time goes, and how to keep the app quick.
**When to use it.** The UI waits on content, or you plan for large answers.

Quick example: batch what one screen needs into one operation.

```ts
import type { ExponentialOperation } from '@exponentialcms/electron/main';

const home: ExponentialOperation = {
  document: `{
    page: node(urlAlias: "/") { name }
    latest: children(parentId: 2, first: 10, sortField: PUBLISHED, sortOrder: DESC) { nodes { id name } }
    menu: children(parentId: 2, depth: 1) { nodes { name urlAlias } }
  }`,
};
```

## Where the time goes

| Step | Cost |
|---|---|
| `ipcRenderer.invoke` to the main process and back | sub-millisecond for small payloads; grows with the answer's size (structured clone, twice) |
| the handler's checks (origin, name, `assertPlainJson`) | microseconds; `assertPlainJson` walks the variables once and serializes them once |
| the request to the site | dominates: about 1 ms on the site for a cached persisted query, 50 ms or more for an ad-hoc one, plus the network |

## Tips

1. **One operation per screen**, with aliases, instead of many small ones: one IPC round trip, one request, and the
   site batches its loading.
2. **Ask only for what you show.** Every field costs on the site and in IPC.
3. **Cache in the main process** for content that changes rarely ([caching.md](caching.md)).
4. **Fail fast offline** with a shorter client timeout ([offline.md](offline.md)).
5. **Large answers**: page lists (`first`/`after`), and keep images as URLs (the page loads them itself).
6. **Concurrent calls** are fine: each `invoke` is independent; the handler awaits each request on its own.

## Limits

| Limit | Default | Option |
|---|---|---|
| variables size | 65 536 bytes of JSON | `maxVariablesBytes` |
| variables depth | 32 | `maxDepth` |
| the site's list size | 25 by default, 100 at most | the query's `limit`/`first` |
| the site's rate limit per key | 600 per minute | on the site |

Raise `maxVariablesBytes` only for operations that need it; a large limit lets a compromised page make the main
process serialize large objects.
