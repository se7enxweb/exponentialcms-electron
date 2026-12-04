/**
 * @exponentialcms/electron: Exponential in Electron apps with the API key kept out of every renderer. Import the main
 * process part from '@exponentialcms/electron/main' and the preload part from '@exponentialcms/electron/preload';
 * this entry re-exports both for tools and tests.
 */
export {
  DEFAULT_CHANNEL,
  assertPlainJson,
  createKeyStore,
  encryptionUsable,
  errorResult,
  exposeExponential,
  originOf,
} from './main.js';
export type {
  ExponentialBridgeErrorCode,
  ExponentialBridgeResult,
  ExponentialOperation,
  ExposeExponentialOptions,
  IpcMainInvokeEventLike,
  IpcMainLike,
  KeyStore,
  KeyStoreOptions,
  SafeStorageLike,
} from './main.js';
export { exponentialBridge } from './preload.js';
export type { ExponentialBridge, IpcRendererLike } from './preload.js';
