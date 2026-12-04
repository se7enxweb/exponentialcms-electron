# Changelog

## 1.0.0 (not released yet)

- Updated: documentation: a guide per topic, deep dives on the IPC bridge, origins and the key store, an API
  reference generated from TSDoc with an example for every export, and 9 runnable examples with Electron stand-ins;
  CI type-checks every code block of the documentation and runs the examples.
- Added: `exposeExponential()` (main process): named operations of an allow-list over IPC, origin checks, plain JSON
  variables, plain-object errors.
- Added: `createKeyStore()`: the API key encrypted with `safeStorage`, file mode 0600.
- Added: `exponentialBridge()` (preload) for `contextBridge.exposeInMainWorld`.
- Added: `originOf()`, `assertPlainJson()`, `errorResult()`.
- Updated: `createKeyStore()` writes atomically (temporary file with flag `wx`, mode checked, then rename), refuses key
  files that are not 0600, and treats the Linux `basic_text` and `unknown` backends as no encryption
  (`encryptionUsable()`).
- Updated: `allowedOrigins` entries must be written exactly as origins; files only with exactly `file://`.
- Updated: network, HTTP and other non-GraphQL failures reach the renderer with a fixed message.
- Updated: the quick start works with sandboxed preloads; `electron` is an optional peer; `typesVersions` for the
  subpaths.
