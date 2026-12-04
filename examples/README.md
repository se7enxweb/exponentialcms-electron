# Examples

**What this is.** Runnable programs covering every export of `@exponentialcms/electron`, without launching Electron:
stand-ins for `ipcMain`, `ipcRenderer` and `safeStorage` ([`_mock/electron.ts`](_mock/electron.ts)), a mock site
([`_mock/site.ts`](_mock/site.ts)), and real files for the key store. Each asserts its results and runs in CI.
**When to use it.** Copy the one closest to your need.

Quick example:

```bash
npm ci && npm run build && npm run examples
```

| # | Example | Shows |
|---|---|---|
| 01 | [quickstart](01-quickstart/) | `exposeExponential`, `exponentialBridge`, `run` |
| 02 | [allow-list-and-mutations](02-allow-list-and-mutations/) | `ExponentialOperation`, setup checks, `unknown-operation` |
| 03 | [origins](03-origins/) | `originOf`, `allowedOrigins`, `forbidden-origin` |
| 04 | [variables](04-variables/) | `assertPlainJson`, `maxVariablesBytes`, `maxDepth`, `invalid-variables` |
| 05 | [errors](05-errors/) | `errorResult`, `ExponentialBridgeResult`, `ExponentialBridgeErrorCode`, redaction |
| 06 | [key-store](06-key-store/) | `createKeyStore`, `KeyStore`, `KeyStoreOptions`, mode 0600, atomic replace |
| 07 | [plaintext-and-backends](07-plaintext-and-backends/) | `encryptionUsable`, `SafeStorageLike`, `allowPlaintext` |
| 08 | [channels-and-dispose](08-channels-and-dispose/) | `DEFAULT_CHANNEL`, `channel`, dispose, a new key at run time |
| 09 | [preload-bridge](09-preload-bridge/) | `exponentialBridge`, `ExponentialBridge`, `IpcRendererLike` |

`IpcMainLike`, `IpcMainInvokeEventLike` and `ExposeExponentialOptions` are used by the stand-ins and examples 08.

In a real app, the main-process code goes into your `main.ts`, the bridge into a bundled preload, and `run()` calls
into the page; `ipc.rendererFor(url)` stands for a window showing `url`.
