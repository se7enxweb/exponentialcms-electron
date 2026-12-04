# Changelog

## 1.0.0 (not released yet)

- Added: `exposeExponential()` (main process): named operations of an allow-list over IPC, origin checks, plain JSON
  variables, plain-object errors.
- Added: `createKeyStore()`: the API key encrypted with `safeStorage`, file mode 0600.
- Added: `exponentialBridge()` (preload) for `contextBridge.exposeInMainWorld`.
- Added: `originOf()`, `assertPlainJson()`, `errorResult()`.
