# Documentation of @exponentialcms/electron

**What this is.** The map of every page about `@exponentialcms/electron`: Exponential in Electron apps with the API
key kept in the main process. **When to use it.** Start here.

Quick example:

```ts
const { node } = await window.exponential.run<{ node: { name: string } | null }>('article', { id: 42 });
```

## Start here

| You are | Read, in this order |
|---|---|
| **new to Electron or Exponential** | [getting-started.md](getting-started.md), [exponential-background.md](exponential-background.md), [examples 01 to 03](../examples/README.md), [glossary.md](glossary.md) |
| **an app developer** | [processes-and-rendering.md](processes-and-rendering.md), [ipc-bridge.md](ipc-bridge.md), [origins.md](origins.md), [key-store.md](key-store.md), [offline.md](offline.md), [testing.md](testing.md) |
| **operations / security review** | [security.md](security.md), [authentication.md](authentication.md), [errors-and-retries.md](errors-and-retries.md), [troubleshooting.md](troubleshooting.md) |
| **a maintainer** | [maintainers.md](maintainers.md), [api-reference.md](api-reference.md), [upgrading.md](upgrading.md) |

## All pages

| Page | What it covers |
|---|---|
| [getting-started.md](getting-started.md) | main process, preload, page, key, editing |
| [installation.md](installation.md) | package managers, entry points, compatibility, bundling the preload |
| [configuration.md](configuration.md) | every option, with type, default and example |
| [api-reference.md](api-reference.md) | every export, generated from TSDoc |
| [authentication.md](authentication.md) | anonymous, keys, tokens, changing them at run time |
| [errors-and-retries.md](errors-and-retries.md) | every code and kind, retries, showing errors |
| [caching.md](caching.md) | what is cached (nothing), a tag cache in the main process |
| [processes-and-rendering.md](processes-and-rendering.md) | main, preload, renderer; SSR, SSG and edge in a desktop app |
| [offline.md](offline.md) | failing fast, keeping copies, edits offline |
| [i18n.md](i18n.md) | content languages, siteaccesses, messages |
| [testing.md](testing.md) | stand-ins for Electron, the mock site, end-to-end |
| [security.md](security.md) | threat model, what the package does, your part |
| [performance.md](performance.md) | costs, tips, limits |
| [ipc-bridge.md](ipc-bridge.md) | deep dive: request, checks, answer, typing, extending |
| [origins.md](origins.md) | deep dive: originOf, allowedOrigins, custom protocols |
| [key-store.md](key-store.md) | deep dive: file format, encryption, atomic writes, errors |
| [guide.md](guide.md) | the whole package on one page |
| [troubleshooting.md](troubleshooting.md), [faq.md](faq.md) | help |
| [exponential-background.md](exponential-background.md), [glossary.md](glossary.md) | reference |
| [upgrading.md](upgrading.md), [maintainers.md](maintainers.md) | policy and development |

Every TypeScript block of these pages is compiled in CI. Electron is not installed in this repository, so its API is
declared for that check in `scripts/doc-shims.d.ts`; a few ambient names (`client`, `window.exponential`,
`keyFromYourSettingsDialog`) are declared in `scripts/doc-globals.d.ts`.
