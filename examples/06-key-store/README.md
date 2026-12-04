# 06: The key store

**Shows:** `createKeyStore()`, `KeyStore` (`get`, `set`, `clear`), `KeyStoreOptions`, with the real `node:fs/promises`
and a stand-in for `safeStorage`.

```bash
npm run build && npm run examples -- 06
```

What `set()` does, in order: refuse anything that is not `expk_...`; encrypt with `safeStorage` (or refuse, see
example 07); write a **new** temporary file next to the key file with flag `wx` and mode 0600; `chmod` it 0600; check
its mode; rename it over the key file. A crash at any point leaves the old key or the new one, never half of one.

What `get()` refuses: a key file whose mode is not 0600 (not on Windows), a file that is not the store's JSON, a
plain-text key without `allowPlaintext`, and an encrypted key while encryption is not available (before
`app.whenReady()`).

In an app, `path` is `join(app.getPath('userData'), 'exponential.key')` and `safeStorage` is Electron's.
