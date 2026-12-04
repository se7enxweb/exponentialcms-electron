# The key store (deep dive)

**What this is.** `createKeyStore()` in full: the file format, encryption and backends, file modes, the atomic
write, every error, and operating-system notes. **When to use it.** Storing an API key on the user's machine.

Quick example:

```ts
import { app, safeStorage } from 'electron';
import { chmod, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKeyStore } from '@exponentialcms/electron/main';

await app.whenReady();
const keys = createKeyStore({ safeStorage, readFile, writeFile, rename, stat, chmod, unlink,
                              path: join(app.getPath('userData'), 'exponential.key') });
await keys.set('expk_12_secret');
console.log(await keys.get()); // 'expk_12_secret'
await keys.clear();
```

## The file

JSON, one object:

```json
{"v":1,"encrypted":true,"data":"<base64 of safeStorage.encryptString(key)>"}
```

With `allowPlaintext` and no real encryption: `{"v":1,"encrypted":false,"data":"expk_..."}`. Any other content is
refused on read ("the key file cannot be read").

## Encryption

`safeStorage` encrypts with the operating system:

| OS | Backed by | Protects against |
|---|---|---|
| macOS | the keychain (an app-specific key) | other users; other apps without keychain access |
| Windows | DPAPI (per user) | other users |
| Linux | the secret service (gnome-keyring, KWallet) | other users; a copied file without the keyring |
| Linux without a keyring | `basic_text`: a password built into Chromium | nothing: **treated as no encryption** |

`encryptionUsable(safeStorage)` is false when encryption is unavailable or the backend is `basic_text` or `unknown`.
None of these protect against code running as the same user while the session is unlocked.

## The write, step by step

`set(key)`:

1. `key` must match `^expk_\S+$`, else `TypeError`.
2. Encrypt if `encryptionUsable()`; else plain text if `allowPlaintext`; else refuse.
3. Write `<path>.<16 hex>.tmp` with flag `wx` (fails if anything, including a link, exists there) and mode 0600.
4. `chmod(temporary, 0o600)` when `chmod` is given (a umask cannot add bits, but some file systems do).
5. Check the temporary file's mode is 0600 (when `checkMode`).
6. `rename(temporary, path)`: atomic on the same file system.
7. On any failure: `unlink(temporary)` when `unlink` is given, then rethrow.

## The read

`get()`: `ENOENT` gives `null`; any other read error is thrown; then the mode check; then parse; then plain text
(only with `allowPlaintext`) or decrypt (only when encryption is available).

## Errors

| Method | Message | Cause |
|---|---|---|
| `set` | `TypeError: An Exponential API key starts with expk_` | not a key |
| `set` | `no real encryption is available ... (allowPlaintext is not set)` | no keyring / `basic_text` |
| `set`, `get` | `the key file has mode 0644, not 0600 ...` | mode check |
| `set` | `EEXIST` from `writeFile` | a leftover temporary name (practically never: the name is random) |
| `get` | `the key file cannot be read` | not the store's JSON |
| `get` | `the key file holds a plain-text key and allowPlaintext is not set` | |
| `get` | `the key is encrypted but encryption is not available in this session (...)` | before `whenReady()`, keyring locked |
| `get` | whatever `safeStorage.decryptString` throws | the file came from another user or machine |
| `clear` | `clear() needs the unlink option` | |

## Operating-system notes

- **Windows**: modes are not checked (`checkMode` defaults to false there); DPAPI and the profile ACLs protect the
  file.
- **Linux**: Electron reports the backend only from version 25 on; earlier versions are trusted when
  `isEncryptionAvailable()` is true.
- **macOS**: the first `encryptString` may ask the user for keychain access for an unsigned app.
- **Moving the profile** to another machine: the encrypted key cannot be decrypted there; ask for the key again.

## Testing

Use real `node:fs/promises` in a temporary folder and a fake `safeStorage` (see `examples/06-key-store` and
`examples/07-plaintext-and-backends`).
