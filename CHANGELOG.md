# Changelog

## 1.0.3 (2026-12-10)

- Updated: Published from GitHub Actions with npm provenance: the package page on npmjs.com links the commit
  and the workflow run that built this version. The code is the same as in 1.0.2.

## 1.0.2 (2026-12-09)

The first release on npm. The GitHub tag v1.0.0 marks an earlier state of this work and was never published
to npm; everything since the start of the package is listed here.

- Updated: The license expression is `MIT OR LGPL-2.1-or-later OR GPL-2.0-or-later`, in that order everywhere.
  LICENSING.md explains the choice, the texts are in the root (LICENSE-*) and in LICENSES/ with REUSE.toml, so
  GitHub and npm both detect the licenses.
- Added: CONTRIBUTING.md, and the release workflow: a tag `v<version>` on main publishes the package to npm with
  provenance after the release gates (metadata, license, docs, npm pack contents, publint, Are the types wrong?).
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
- Updated: the README follows the shared standard of the SDK: install with peers, configuration and errors tables, a runtime table that says what CI really runs (Electron, macOS and Windows are not tested in CI), security, related packages, and where to render content (the renderer packages; this package is the transport).
- Updated: CI runs the release gates as blocking checks.

