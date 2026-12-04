# 01: Quick start

The whole round trip, with stand-ins for Electron's `ipcMain`, `ipcRenderer` and the page: the main process registers
the handler with the allow-list, the preload builds the bridge, the page runs an operation by name.

**Shows:** `exposeExponential()`, `exponentialBridge()`, `ExponentialBridge.run()`.

```bash
npm run build && npm run examples -- 01
```

In a real app the three parts live in three files (`main.ts`, `preload.ts`, the page). The stand-ins in
[`../_mock/electron.ts`](../_mock/electron.ts) connect them like Electron does, structured clone included, and the
mock site answers like `/api/graphql`.
