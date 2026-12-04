# 09: The preload bridge

**Shows:** `exponentialBridge()`, `ExponentialBridge`, `IpcRendererLike`.

```bash
npm run build && npm run examples -- 09
```

`run(name, variables = {})` invokes the channel with `{ name, variables }`. An answer `{ ok: true, data }` resolves
with `data`; anything else rejects with `Error('<code>: <message>')`, `request-failed: The request failed` when the
answer has neither. An empty name throws `TypeError` before anything is sent.

A sandboxed preload (`sandbox: true`, the default since Electron 20) cannot `require()` this package: bundle the
preload, or copy the inline bridge from the README. Both behave like this example.
