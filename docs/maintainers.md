# Maintainer guide

**What this is.** How `@exponentialcms/electron` is built, tested and released, and how to extend it safely.
**When to use it.** Before a pull request, and before a release.

Quick example, the full local check CI runs:

```bash
npm ci
npm run lint && npm run typecheck && npm test && npm run build && npm run check:cjs && npm run docs:check && npm run examples && npm pack --dry-run
```

## Architecture

```text
src/
  index.ts     re-exports both halves (tools and tests)
  main.ts      the main-process half: exposeExponential, the checks, errorResult, the key store
  preload.ts   the preload half: exponentialBridge
test/          node:test against fake ipcMain, ipcRenderer, safeStorage and real files
examples/      runnable examples; _mock/ has the mock site and the Electron stand-ins
scripts/       build, CJS check, tests, docs and examples tooling; doc-shims.d.ts declares `electron` for the doc check
docs/          these documents; api-reference.md is generated
```

Design rules:

- **No import of `electron`.** Every Electron object is a structural type (`IpcMainLike`, `IpcRendererLike`,
  `SafeStorageLike`). The package stays testable without Electron and works with any Electron in the peer range.
- **The main process is the only place with the client and the key.** Nothing in `preload.ts` may hold or receive
  either.
- **Deny by default.** Unknown origin, unknown name, odd variables: refused before the site is asked.
- **Fixed error texts.** Only GraphQL messages pass, redacted; anything from HTTP bodies or network errors stays in the
  main process.
- **Setup fails loudly.** Misconfigurations (`allowedOrigins`, unmarked mutations) throw at start-up, not at the first
  request.

## Build and checks

| Script | Does |
|---|---|
| `npm run build` | ESM and CommonJS builds into `dist/` |
| `npm run check:cjs` | loads every entry point with `require()` |
| `npm test` | the unit tests |
| `npm run docs:api` | regenerates `docs/api-reference.md` from TSDoc |
| `npm run docs:check` | fails on a stale API reference or an export without an example, then type-checks every code block (Electron declared by `scripts/doc-shims.d.ts`) |
| `npm run examples` | compiles and runs `examples/*/main.ts` |

Run builds niced on shared hosts.

## CI

`.github/workflows/ci.yml` runs on Node 20, 22 and 24: lint, typecheck, test, build, check:cjs, docs:check, examples,
pack --dry-run. `live.yml` runs a daily smoke test against a live Exponential 6 site (it needs repository secrets).
CI never launches Electron.

## Adding things

### A check in the handler

Add it in `exposeExponential()` between the existing steps, returning `failure(<code>, <fixed message>)`; prefer an
existing code (a new code is a minor release, and breaks exhaustive `switch` statements in apps: say so in the
changelog). Document it in [ipc-bridge.md](ipc-bridge.md) (the ordered list), [errors-and-retries.md](errors-and-retries.md)
and [troubleshooting.md](troubleshooting.md); add a refusal to an example.

### An option

Add it to `ExposeExponentialOptions` or `KeyStoreOptions` with TSDoc stating the default, keep the default behavior,
document it in [configuration.md](configuration.md), and cover it in an example.

### A new Electron object

Add a structural `...Like` interface with only the members used, export it, and add it to `scripts/doc-shims.d.ts`
and `examples/_mock/electron.ts`.

### A datatype or field of the site

Nothing changes here: operations are documents of your app. Datatypes belong to `@exponentialcms/datatypes`,
generated types to `@exponentialcms/codegen`.

### Regenerating from the schema

There is no generated code in this package. Apps that generate types for their operations run
`@exponentialcms/codegen` when the site's `schemaHash` changes.

## Release checklist

Releases are made by a maintainer by hand. **A published version is permanent**: never re-publish, move or delete a
tag.

1. Choose the version ([upgrading.md](upgrading.md)); check existing tags (`git tag -l 'v*' --sort=version:refname`)
   and `npm view @exponentialcms/electron versions`.
2. Update `version` and the `CHANGELOG.md` heading in one commit.
3. Full check on a clean checkout; CI green on `main`.
4. Run the end-to-end smoke test with a real Electron on macOS, Windows and Linux (the preload loads sandboxed, the key
   store works with the OS keyring).
5. `npm pack` and inspect the tarball (`dist/`, `src/`, `docs/`, README, LICENSE, CHANGELOG; no build output).
6. Tag, publish, create the GitHub release.
7. Raise the `@exponentialcms/client` dev dependency pin when the client changes.
