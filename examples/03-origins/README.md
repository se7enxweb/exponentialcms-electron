# 03: Origins

**Shows:** `originOf()`, the `allowedOrigins` option, its setup checks, and `forbidden-origin`.

```bash
npm run build && npm run examples -- 03
```

| Page loaded from | `originOf()` | Write in `allowedOrigins` |
|---|---|---|
| `app://bundle/index.html` (a custom protocol) | `app://bundle` | `app://bundle` |
| `http://localhost:5173/` (a dev server) | `http://localhost:5173` | `http://localhost:5173`, in development only |
| `https://app.example.com/x` | `https://app.example.com` | `https://app.example.com` |
| `file:///.../index.html` | `file://` | `file://` (every local file: prefer a custom protocol) |
| `about:blank`, `data:...`, `blob:...` | `null` | cannot be allowed |

The check runs on **every** request, with the frame's current address: a window that navigated elsewhere is refused
from then on.
