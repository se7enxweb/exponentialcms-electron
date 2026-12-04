# 08: Channels and dispose

**Shows:** `DEFAULT_CHANNEL`, the `channel` option and parameter, the dispose function `exposeExponential()` returns,
and exposing a new client after the key changed.

```bash
npm run build && npm run examples -- 08
```

- Electron allows one handler per channel; registering a second throws. Call the dispose function first.
- The client is captured when you call `exposeExponential()`. After the user enters or removes a key, dispose and
  expose again with a new client (`client.with({ auth: apiKey(key) })`).
- With several sites, give each its own channel, and pass the same name to `exponentialBridge(ipcRenderer, channel)`.
- When no handler is registered, the page's `run()` rejects with Electron's own error (not a bridge code).
