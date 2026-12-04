# Authentication

**What this is.** Who the requests of an Electron app run as: anonymous, a personal API key, a visitor's OAuth token;
where each credential lives; and how to change it at run time. **When to use it.** Before the app reads anything the
role *Anonymous* may not read, and before any mutation.

Quick example: the key comes from the key store and goes into the client, in the main process only.

```ts
import { app, safeStorage } from 'electron';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { apiKey, createClient } from '@exponentialcms/client';
import { createKeyStore } from '@exponentialcms/electron/main';

await app.whenReady();
const keys = createKeyStore({ safeStorage, ...fs, path: join(app.getPath('userData'), 'exponential.key') });
const key = await keys.get();
const main = createClient({ url: 'https://www.example.com', ...(key ? { auth: apiKey(key) } : {}) });
```

## The rule

**Credentials never enter a renderer.** The client is created in the main process with its `auth`; the page calls
`run(name, variables)` and gets data. Neither the key nor the `Authorization` header crosses IPC, and error messages
that look like a credential are redacted before they do (see [errors-and-retries.md](errors-and-retries.md)).

## Which credential

| App | Credential | Lives in |
|---|---|---|
| a public reader (news, docs, a kiosk) | none: anonymous | nothing to store |
| an internal tool for one team | a personal API key per installation, with `graphql:read` (and `graphql:write` to edit), typed in once by the user | the key store (`safeStorage`, 0600 file) |
| an app where each user signs in to the site | an OAuth token per user | your own token storage, also with `safeStorage` |
| a demo build | a **public read key** (read-only, named siteaccesses, own rate limit) | may ship in the app |

Do not ship a personal key inside the app bundle: anyone can unpack an `.asar` file. A key typed in by the user and
stored with `safeStorage` stays on that machine, encrypted.

## Personal API keys

```ts
import { apiKey, createClient } from '@exponentialcms/client';

declare const storedKey: string; // from keys.get()
const signedIn = createClient({ url: 'https://www.example.com', auth: apiKey(storedKey) });
```

- A key is `expk_<id>_<secret>`, made on the site under My account > API access, shown once.
- `graphql:read` for queries, `graphql:write` (with read) for mutations; the key's owner still needs the policies.
- `createKeyStore().set()` refuses anything that does not start with `expk_` (`TypeError`), as `apiKey()` does.
- Limit the key to the siteaccesses the app reads (on the site: `--key-siteaccess`).

## OAuth tokens

For a user who signs in with their own account, keep the token (and refresh token) in the main process and pass
`bearerToken()`:

```ts
import { bearerToken, createClient } from '@exponentialcms/client';

declare const tokens: { access: string; refresh(): Promise<boolean> };
const asUser = createClient({ url: 'https://www.example.com', auth: bearerToken(() => tokens.access, () => tokens.refresh()) });
```

This package stores API keys only; store tokens with `safeStorage` the same way (encrypt, 0600, atomic replace), or
reuse `createKeyStore()` for a token that starts with `expk_` (it will refuse anything else).

## Changing the credential at run time

The client is captured by `exposeExponential()`. When the user enters, changes or removes a key:

```ts
import { ipcMain } from 'electron';
import { apiKey, createClient } from '@exponentialcms/client';
import { exposeExponential, type ExponentialOperation, type KeyStore } from '@exponentialcms/electron/main';

declare const operations: Record<string, ExponentialOperation>;
let dispose = (): void => undefined;

async function useKey(keys: KeyStore, key: string | null): Promise<void> {
  if (key) await keys.set(key); else await keys.clear();
  dispose();
  const next = createClient({ url: 'https://www.example.com', ...(key ? { auth: apiKey(key) } : {}) });
  dispose = exposeExponential({ ipcMain, client: next, allowedOrigins: ['app://bundle'], operations });
}
```

Requests already in flight finish with the old client. Tell the page to reload what it shows.

## How the app knows who it is

Add an operation for it:

```ts
import type { ExponentialOperation } from '@exponentialcms/electron/main';

const whoAmI: ExponentialOperation = { document: '{ currentUser { name signedInBy } siteaccess { name } }' };
```

`signedInBy` answers `anonymous`, `apikey` or `token`.

## What the site refuses

| Situation | The page gets |
|---|---|
| a wrong or revoked key (401) | `request-failed` with `kind` `graphql` or `http`, status 401 |
| a mutation without `graphql:write` | `request-failed`, codes `['FORBIDDEN']` |
| content the user may not read | not an error: the field is `null` |

A personal key's settings page on the site can revoke it at once; the app then gets 401 until a new key is entered.
