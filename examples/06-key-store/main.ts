// The API key on disk: encrypted with safeStorage, mode 0600, replaced atomically.
import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createKeyStore, type KeyStore, type KeyStoreOptions } from '@exponentialcms/electron/main';
import { fakeSafeStorage } from '../_mock/electron.js';
import { show } from '../_mock/site.js';

// a scratch folder below build-examples/ stands in for app.getPath('userData')
const userData = join('build-examples', 'out', '06-user-data');
await rm(userData, { recursive: true, force: true });
await mkdir(userData, { recursive: true });
const path = join(userData, 'exponential.key');

const options: KeyStoreOptions = { safeStorage: fakeSafeStorage(), readFile, writeFile, rename, stat, chmod, unlink, path };
const keys: KeyStore = createKeyStore(options);

assert.equal(await keys.get(), null); // nothing stored yet
await keys.set('expk_12_s3cret');
assert.equal(await keys.get(), 'expk_12_s3cret');

const file = await readFile(path, 'utf8');
show(file);
assert.equal(file.includes('s3cret'), false, 'never in clear');
assert.equal(JSON.parse(file).encrypted, true);
if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600);
assert.deepEqual(await readdir(userData), ['exponential.key'], 'no temporary file left behind');

// replacing the key: a new file, renamed over the old one
await keys.set('expk_13_newer');
assert.equal(await keys.get(), 'expk_13_newer');

// only expk_ keys
await assert.rejects(keys.set('ghp_notakey'), TypeError);

// a key file someone made readable for others is refused
if (process.platform !== 'win32') {
  await chmod(path, 0o644);
  await assert.rejects(keys.get(), /has mode 0644, not 0600/);
  await chmod(path, 0o600);
}

// a damaged file
await writeFile(path, 'not json', { mode: 0o600 });
await assert.rejects(keys.get(), /cannot be read/);

// clear() needs unlink; a missing file is fine
await keys.clear();
await keys.clear();
assert.equal(await keys.get(), null);
const withoutUnlink: KeyStoreOptions = { ...options };
delete withoutUnlink.unlink;
await assert.rejects(createKeyStore(withoutUnlink).clear(), /needs the unlink option/);
