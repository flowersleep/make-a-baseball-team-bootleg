import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { BaseballDesktopBridge } from '../src/desktop/bridge';
import { makeSave, SaveError } from '../src/save/format';
import { nativeStore } from '../src/save/native';
import { rotateBackups, setAsideDamaged } from '../src/save/store';
const require = createRequire(import.meta.url);
const { createSaveFiles } = require('../desktop/save-files.cjs') as { createSaveFiles(directory: string): BaseballDesktopBridge['save'] };
async function disk() {
  const root = join(process.cwd(), '..', 'native-integrity-tests');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'save-'));
  const files = createSaveFiles(directory);
  return { directory, files, store: nativeStore(files) };
}

describe('native envelope and source recovery integration', () => {
  it('quarantines a checksum failure without overwriting the valid backup during later rotation', async () => {
    const { directory, store } = await disk();
    const valid = makeSave('valid-backup');
    await store.put('auto', valid);
    await store.copy('auto', 'auto-1');
    const bad = await readFile(join(directory, 'auto.mbtsave'));
    bad[bad.length - 4] = bad[bad.length - 4]! ^ 1;
    await writeFile(join(directory, 'auto.mbtsave'), bad);
    await expect(store.get('auto')).rejects.toBeInstanceOf(SaveError);
    await setAsideDamaged(store);
    expect(await store.get('auto')).toBeNull();
    expect(await readFile(join(directory, 'auto-damaged.mbtsave'))).toEqual(bad);
    await rotateBackups(store);
    expect(await store.get('auto-1')).toEqual(valid);
    expect(await store.get('auto-2')).toEqual(valid);
  });

  it('classifies invalid envelope and invalid compressed payload as damaged, not an I/O fallback', async () => {
    const { directory, store } = await disk();
    await writeFile(join(directory, 'auto.mbtsave'), 'not an envelope');
    await expect(store.get('auto')).rejects.toMatchObject({ problem: 'damaged' });
    const payload = Buffer.from('not gzip');
    const hash = createHash('sha256').update(payload).digest('hex');
    await writeFile(join(directory, 'auto.mbtsave'), Buffer.concat([Buffer.from(`MBT-SAVE/1\n${hash}\n`), payload]));
    await expect(store.get('auto')).rejects.toMatchObject({ problem: 'damaged' });
  });

  it('leaves disk I/O errors distinguishable from damaged-save errors', async () => {
    const { files } = await disk();
    files.read = async () => { throw new Error('EACCES: permission denied'); };
    const store = nativeStore(files);
    try { await store.get('auto'); throw new Error('expected read error'); }
    catch (error) {
      expect(error).not.toBeInstanceOf(SaveError);
      expect(String(error)).toContain('EACCES');
    }
  });
});
