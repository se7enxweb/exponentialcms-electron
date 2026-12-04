/**
 * The preload half of @exponentialcms/electron: a small bridge that a preload script hands to the page with
 * contextBridge. The page can only name an operation of the main process's allow-list and pass variables; it never
 * sees the client, the key or ipcRenderer itself.
 *
 *   // preload.cjs
 *   const { contextBridge, ipcRenderer } = require('electron');
 *   const { exponentialBridge } = require('@exponentialcms/electron/preload');
 *   contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
 *
 *   // in the page
 *   const { node } = await window.exponential.run('article', { id: 42 });
 */

/**
 * The part of Electron's `ipcRenderer` the bridge uses: `invoke()`. Electron's own `ipcRenderer` fits; so does a fake
 * in tests.
 *
 * @example
 * ```ts
 * import type { IpcRendererLike } from '@exponentialcms/electron/preload';
 *
 * // a fake that answers every request with data
 * const fakeIpcRenderer: IpcRendererLike = {
 *   invoke: async (_channel, request) => ({ ok: true, data: { echo: request } }),
 * };
 * ```
 */
export interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}

/**
 * What the page gets: one function, `run(name, variables)`, which resolves with the operation's data or rejects with
 * an `Error` whose message starts with the code (`unknown-operation: This operation is not allowed`).
 *
 * @example
 * ```ts
 * import type { ExponentialBridge } from '@exponentialcms/electron/preload';
 *
 * async function title(bridge: ExponentialBridge, id: number): Promise<string> {
 *   const data = await bridge.run<{ node: { name: string } | null }>('article', { id });
 *   return data.node?.name ?? 'Not found';
 * }
 * ```
 */
export interface ExponentialBridge {
  /** Runs a named operation; resolves with its data, rejects with an Error whose message starts with the code. */
  run<TData = unknown>(name: string, variables?: Record<string, unknown>): Promise<TData>;
}

/**
 * The object to pass to `contextBridge.exposeInMainWorld`. Errors cross the context bridge as plain `Error` objects,
 * so the code is the start of the message; `kind`, `codes` and `status` of the answer do not reach the page.
 *
 * @param ipcRenderer - Electron's `ipcRenderer` (or a fake).
 * @param channel - Default `exponential`; the same as `exposeExponential({ channel })`.
 * @throws TypeError from `run()` when the name is empty or not a string.
 *
 * @example
 * ```ts
 * import { contextBridge, ipcRenderer } from 'electron';
 * import { exponentialBridge } from '@exponentialcms/electron/preload';
 *
 * // preload script (bundled, or with sandbox: false)
 * contextBridge.exposeInMainWorld('exponential', exponentialBridge(ipcRenderer));
 * ```
 */
export function exponentialBridge(ipcRenderer: IpcRendererLike, channel = 'exponential'): ExponentialBridge {
  return {
    async run<TData = unknown>(name: string, variables: Record<string, unknown> = {}): Promise<TData> {
      if (typeof name !== 'string' || name === '') {
        throw new TypeError('run() needs the name of an operation');
      }
      const answer: unknown = await ipcRenderer.invoke(channel, { name, variables });
      if (typeof answer === 'object' && answer !== null && (answer as { ok?: unknown }).ok === true) {
        return (answer as { data: TData }).data;
      }
      const error = (answer as { error?: { code?: unknown; message?: unknown } } | null)?.error;
      const code = typeof error?.code === 'string' ? error.code : 'request-failed';
      const message = typeof error?.message === 'string' ? error.message : 'The request failed';
      throw new Error(`${code}: ${message}`);
    },
  };
}
