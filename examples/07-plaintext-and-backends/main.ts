// When there is no real encryption (Linux without a keyring, the basic_text backend), the store refuses, unless you opt in.
import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKeyStore, encryptionUsable, type SafeStorageLike } from '@exponentialcms/electron/main';
import { fakeSafeStorage } from '../_mock/electron.js';
import { show } from '../_mock/site.js';

const userData = join('build-examples', 'out', '07-user-data');
await rm(userData, { recursive: true, force: true });
await mkdir(userData, { recursive: true });
const path = join(userData, 'exponential.key');
const fs = { readFile, writeFile, rename, stat, chmod, unlink, path };

const keychain: SafeStorageLike = fakeSafeStorage();                              // macOS, Windows: no backend reported
const libsecret: SafeStorageLike = fakeSafeStorage({ backend: 'gnome_libsecret' }); // Linux with a keyring
const basicText: SafeStorageLike = fakeSafeStorage({ backend: 'basic_text' });    // Linux without one: a built-in password
const none: SafeStorageLike = fakeSafeStorage({ available: false });              // no encryption at all

assert.equal(encryptionUsable(keychain), true);
assert.equal(encryptionUsable(libsecret), true);
assert.equal(encryptionUsable(basicText), false);
assert.equal(encryptionUsable(fakeSafeStorage({ backend: 'unknown' })), false);
assert.equal(encryptionUsable(none), false);

// refused without allowPlaintext
await assert.rejects(createKeyStore({ ...fs, safeStorage: basicText }).set('expk_1_x'), /no real encryption is available/);
await assert.rejects(createKeyStore({ ...fs, safeStorage: none }).set('expk_1_x'), /no real encryption is available/);

// accepted with it: the key is stored in clear, still with mode 0600
const plain = createKeyStore({ ...fs, safeStorage: basicText, allowPlaintext: true });
await plain.set('expk_1_plain');
show(await readFile(path, 'utf8'));
assert.equal(JSON.parse(await readFile(path, 'utf8')).encrypted, false);
assert.equal(await plain.get(), 'expk_1_plain');

// a store without allowPlaintext refuses to read that file, even on a system with a keyring
await assert.rejects(createKeyStore({ ...fs, safeStorage: keychain }).get(), /plain-text key and allowPlaintext is not set/);

// an encrypted key read while encryption is unavailable (before app.whenReady(), or the keyring is locked)
await createKeyStore({ ...fs, safeStorage: keychain }).set('expk_2_enc');
await assert.rejects(createKeyStore({ ...fs, safeStorage: none }).get(), /encryption is not available in this session/);
