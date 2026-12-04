// Ambient names the documentation's code blocks may use without setting them up first (scripts/check-doc-blocks.mjs
// type-checks every block with these files). Each stands for something your own Electron app has.
import type { ExponentialClient } from '@exponentialcms/client';
import type { ExponentialBridge } from '@exponentialcms/electron/preload';

declare module '@exponentialcms/electron/preload' {
  // For the documents only: a run() without a type argument answers the shape of their `article` operation, standing
  // for the types an app generates for its operations. A block that passes a type (run<T>()) gets exactly that.
  interface ExponentialBridge {
    run<TData = { node: { name: string } | null }>(name: string, variables?: Record<string, unknown>): Promise<TData>;
  }
}

declare global {
  /** A client of your site in the main process, as `createClient({ url, siteaccess })` makes it. */
  const client: ExponentialClient;
  /** The API key the user typed into your settings dialog. */
  const keyFromYourSettingsDialog: string;
  /** The bridge the preload script exposed (`contextBridge.exposeInMainWorld('exponential', ...)`). */
  interface Window {
    exponential: ExponentialBridge;
  }
}

export {};
