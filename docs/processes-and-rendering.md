# Processes, rendering and where code runs

**What this is.** Where each part of `@exponentialcms/electron` runs (main process, preload, renderer), what each may
hold, and how server-side rendering, static generation and the edge relate to a desktop app (mostly: they do not).
**When to use it.** Designing the app's architecture, or deciding where a piece of code belongs.

Quick example, the boundary in one table:

| Process | Runs | Holds | Imports |
|---|---|---|---|
| main | Node.js | the client, the key, the allow-list | `@exponentialcms/electron/main`, `@exponentialcms/client` |
| preload | a sandboxed renderer context | `ipcRenderer` (only here) | `@exponentialcms/electron/preload` (bundled) |
| renderer (page) | Chromium | `window.exponential` only | nothing from this package at run time |

## The main process

- Creates the client (`createClient`) with its credentials, and calls `exposeExponential()` once per channel.
- Owns the key store. `safeStorage` works only after `app.whenReady()`.
- Is the only place with network access to the site in this design. Requests use the main process's `fetch`
  (Node's): the site sees no browser `Origin` header, so **CORS does not apply**.

## The preload

- Runs before the page, in its own JavaScript world (context isolation).
- Hands the page exactly one object with `contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer))`.
- Must not expose `ipcRenderer` itself: the page could then invoke any channel.
- Is sandboxed by default (Electron 20+): bundle it, or use the inline bridge of the README.

## The renderer

- Calls `window.exponential.run(name, variables)`.
- Treats everything it shows as data: escape names, sanitize rich text HTML (`@exponentialcms/richtext` renders it
  with an allow-list), never `innerHTML` a string from the site without that.
- Can be any UI stack (React, Vue, Svelte, plain DOM). The framework packages of this SDK expect a client in the
  page; in Electron, give them a thin adapter over `run()` instead, or render in the main process and send HTML.

## Rendering strategies

| Strategy | In Electron |
|---|---|
| client-side rendering | the usual way: the page asks through the bridge and renders |
| server-side rendering (SSR) | possible: render HTML in the main process and serve it from your custom protocol handler (`protocol.handle('app', ...)`), so the page never asks at all |
| static generation (SSG) | ship pre-built content in the app bundle for first start or offline use; refresh it through the bridge |
| edge | does not apply: there is no edge between the app and the site |

## Several windows

Every window whose page has an allowed origin can call the same handler; the handler is registered once per channel,
not per window. Give windows with less trust (a help viewer that loads remote pages) another origin that is not in
`allowedOrigins`, or no preload at all.

## Utility processes and workers

A `utilityProcess` or a worker thread can hold a client of its own; it is not a renderer and needs no bridge. Keep
the key in one place (the main process) and pass the client's results, not the key.
