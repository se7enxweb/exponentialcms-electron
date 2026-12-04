// The preload half on its own: what run() sends, what it returns, how it fails.
import assert from 'node:assert/strict';
import { exponentialBridge, type ExponentialBridge, type IpcRendererLike } from '@exponentialcms/electron/preload';
import { show } from '../_mock/site.js';

const sent: unknown[][] = [];
const answers: unknown[] = [
  { ok: true, data: { node: { name: 'Home' } } },
  { ok: false, error: { code: 'forbidden-origin', message: 'This page may not ask for Exponential content' } },
  null, // an answer that is not a bridge result at all
  { ok: true, data: null },
];
const ipcRenderer: IpcRendererLike = {
  invoke: async (channel, ...args) => {
    sent.push([channel, ...args]);
    return answers.shift();
  },
};
const bridge: ExponentialBridge = exponentialBridge(ipcRenderer);

assert.deepEqual(await bridge.run('home'), { node: { name: 'Home' } });
assert.deepEqual(sent[0], ['exponential', { name: 'home', variables: {} }]); // variables default to {}

await assert.rejects(bridge.run('home'), (error: Error) => error.message === 'forbidden-origin: This page may not ask for Exponential content');
await assert.rejects(bridge.run('home'), /^Error: request-failed: The request failed$/);
assert.equal(await bridge.run('home'), null); // data may be null

// a missing name never reaches the main process
await assert.rejects(bridge.run(''), TypeError);
assert.equal(sent.length, 4);
show('bridge ok');
