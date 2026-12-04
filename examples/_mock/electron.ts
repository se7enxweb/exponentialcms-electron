/**
 * Stand-ins for the parts of Electron this package uses, for the examples (Electron is never launched): an ipcMain
 * and an ipcRenderer wired to each other, so `ipcRenderer.invoke()` reaches the handler `exposeExponential()`
 * registered, with the sending frame's URL you choose; and a safeStorage that really encrypts (AES-GCM would need a
 * key store of its own, so this one XORs with a fixed pad: enough to prove the file never holds the key in clear).
 */
import type { IpcMainInvokeEventLike, IpcMainLike, SafeStorageLike } from '@exponentialcms/electron/main';
import type { IpcRendererLike } from '@exponentialcms/electron/preload';

type Handler = (event: IpcMainInvokeEventLike, ...args: unknown[]) => unknown;

export interface FakeIpc {
  ipcMain: IpcMainLike;
  /** An ipcRenderer of a frame showing `frameUrl` (null: a frame that is gone). */
  rendererFor(frameUrl: string | null): IpcRendererLike;
  /** The channels with a handler. */
  channels(): string[];
}

/** An ipcMain and renderers of frames, connected like Electron connects them (structured clone included). */
export function fakeIpc(): FakeIpc {
  const handlers = new Map<string, Handler>();
  return {
    ipcMain: {
      handle(channel, listener) {
        if (handlers.has(channel)) throw new Error(`Attempted to register a second handler for '${channel}'`);
        handlers.set(channel, listener);
      },
      removeHandler(channel) {
        handlers.delete(channel);
      },
    },
    rendererFor(frameUrl) {
      return {
        async invoke(channel, ...args) {
          const handler = handlers.get(channel);
          if (!handler) throw new Error(`Error invoking remote method '${channel}': No handler registered for '${channel}'`);
          // Electron copies arguments and answers with the structured clone algorithm
          const event: IpcMainInvokeEventLike = { senderFrame: frameUrl === null ? null : { url: frameUrl } };
          return structuredClone(await handler(event, ...args.map((a) => structuredClone(a))));
        },
      };
    },
    channels: () => [...handlers.keys()],
  };
}

const PAD = new TextEncoder().encode('exponential-electron-example-pad');

/** A safeStorage stand-in. `backend` is what getSelectedStorageBackend() answers (Linux); `available` is isEncryptionAvailable(). */
export function fakeSafeStorage(options: { available?: boolean; backend?: string } = {}): SafeStorageLike {
  const xor = (bytes: Uint8Array): Uint8Array => bytes.map((b, i) => b ^ (PAD[i % PAD.length] ?? 0));
  const storage: SafeStorageLike = {
    isEncryptionAvailable: () => options.available ?? true,
    encryptString: (text) => xor(new TextEncoder().encode(text)),
    decryptString: (bytes) => new TextDecoder().decode(xor(bytes)),
  };
  if (options.backend !== undefined) {
    const backend = options.backend;
    storage.getSelectedStorageBackend = () => backend;
  }
  return storage;
}
