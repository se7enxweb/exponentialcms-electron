# Changelog

## 1.0.0 (not released yet)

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
