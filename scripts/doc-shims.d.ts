// Module shims for the documentation's code blocks (scripts/check-doc-blocks.mjs): Electron is not a dependency of
// this package (its objects are typed structurally), so the parts of `electron` the documents use are declared here,
// with the shapes Electron gives them. They are for the type check of the documents only.
declare module 'electron' {
  import type { IpcMainLike, IpcMainInvokeEventLike, IpcRendererLike, SafeStorageLike } from '@exponentialcms/electron/main';
  import type { IpcRendererLike as PreloadIpcRendererLike } from '@exponentialcms/electron/preload';

  export const app: {
    whenReady(): Promise<void>;
    getPath(name: 'userData' | 'temp' | 'appData'): string;
    getAppPath(): string;
    getLocale(): string;
    on(event: 'will-quit' | 'window-all-closed' | 'web-contents-created', listener: (...args: never[]) => void): void;
    quit(): void;
    isPackaged: boolean;
  };
  export const ipcMain: IpcMainLike & {
    handle(channel: string, listener: (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown): void;
  };
  export const ipcRenderer: IpcRendererLike & PreloadIpcRendererLike;
  export const safeStorage: Required<SafeStorageLike>;
  export const contextBridge: { exposeInMainWorld(key: string, api: unknown): void };
  export const protocol: {
    handle(scheme: string, handler: (request: Request) => Response | Promise<Response>): void;
    registerSchemesAsPrivileged(schemes: { scheme: string; privileges: Record<string, boolean> }[]): void;
  };
  export const net: { fetch(input: string, init?: RequestInit): Promise<Response> };
  export interface WebContents {
    on(event: 'will-navigate', listener: (event: { preventDefault(): void; url: string }) => void): void;
    setWindowOpenHandler(handler: (details: { url: string }) => { action: 'deny' | 'allow' }): void;
  }
  export class BrowserWindow {
    constructor(options: { width?: number; height?: number; webPreferences: { preload?: string; contextIsolation?: boolean; sandbox?: boolean; nodeIntegration?: boolean } });
    loadURL(url: string): Promise<void>;
    webContents: WebContents;
  }
}
