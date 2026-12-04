# Installation

**What this is.** How to add `@exponentialcms/electron` to an Electron app with each package manager, which Electron
and Node versions it needs, and how the two halves (main and preload) are imported. **When to use it.** Setting up a
project.

Quick example:

```bash
npm install @exponentialcms/client @exponentialcms/electron
```

## Package managers

| Tool | Command |
|---|---|
| npm | `npm install @exponentialcms/client @exponentialcms/electron` |
| pnpm | `pnpm add @exponentialcms/client @exponentialcms/electron` |
| Yarn | `yarn add @exponentialcms/client @exponentialcms/electron` |
| Bun | `bun add @exponentialcms/client @exponentialcms/electron` |
| Deno | not a target: Electron apps run on Node.js |

No runtime dependencies. `@exponentialcms/client` is a required peer; `electron` (28 or later) is an optional peer,
because the package never imports it.

### Before the first npm release

Install both from GitHub; they build themselves on install (`prepare`):

```bash
npm install github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-electron
pnpm add github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-electron
yarn add @exponentialcms/client@github:se7enxweb/exponentialcms-client @exponentialcms/electron@github:se7enxweb/exponentialcms-electron
bun add github:se7enxweb/exponentialcms-client github:se7enxweb/exponentialcms-electron
```

Pin commits for reproducible builds (`github:se7enxweb/exponentialcms-electron#<commit>`).

## Entry points

| Import | For | Contains |
|---|---|---|
| `@exponentialcms/electron/main` | the main process | `exposeExponential`, `createKeyStore`, `encryptionUsable`, `originOf`, `assertPlainJson`, `errorResult`, `DEFAULT_CHANNEL` and their types |
| `@exponentialcms/electron/preload` | the preload script | `exponentialBridge` and its types |
| `@exponentialcms/electron` | tools and tests | everything of both |

Import each half from its own path, so the preload bundle never contains the main-process code. ESM and CommonJS
builds both exist for every path, with types (`typesVersions` covers TypeScript's older `node` resolution).

## Compatibility

| | Supported | Tested in CI |
|---|---|---|
| Node.js (tests, tooling) | 20, 22, 24 | yes |
| Electron | 28 and later (peer range) | no: CI never launches Electron; the IPC and `safeStorage` objects are stand-ins with Electron's shapes |
| `getSelectedStorageBackend()` | Linux, Electron 25 and later | no |
| Operating systems | macOS, Windows, Linux | key file mode checks run on Linux in CI; Windows skips them by design |
| TypeScript | 5.x | yes |
| Module formats | ESM and CommonJS | yes (`check:cjs`, `npm pack --dry-run`) |
| Exponential | 6.0 and later, GraphQL API on | through the client |

## Bundling the preload

Since Electron 20 renderers are sandboxed by default, and a sandboxed preload can `require()` only `electron`, a few
Node built-ins (`events`, `timers`, `url`) and Electron's polyfills. Bundle the preload so this package is inlined:

| Tool | Setting |
|---|---|
| esbuild | `esbuild preload.ts --bundle --platform=node --format=cjs --external:electron --outfile=dist/preload.js` |
| Vite (electron-vite) | the `preload` build of the config bundles by default |
| Electron Forge with webpack or Vite | the preload entry of the plugin |

Or write the bridge inline (README, "Quick start"). Without the sandbox (`sandbox: false`), `require()` loads the
CommonJS build directly; keep the sandbox on unless you have a reason.

## TypeScript

The types work with `moduleResolution` `node16`, `nodenext`, `bundler`, and `node` (via `typesVersions`). Electron's
own types are not referenced: `ipcMain`, `ipcRenderer` and `safeStorage` match the structural types
`IpcMainLike`, `IpcRendererLike` and `SafeStorageLike`.
