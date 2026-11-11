import type { BaseballDesktopBridge } from '../desktop/bridge';
import { parseSave, SaveError, serializeSave } from './format';
import { encodeSaveParts, needsSaveParts, parseSaveParts } from './parts';
import type { SaveStore } from './store';

/** Source save schema and validation, backed by portable desktop files. No memory fallback. */
export function nativeStore(save: BaseballDesktopBridge['save']): SaveStore {
  return {
    kind: 'native',
    async get(slot) {
      try {
        const text = await (save.readParts?save.readParts(slot):save.read(slot));
        if(text===null)return null;
        if(typeof text==='string')return parseSave(text);
        return parseSaveParts(text);
      } catch (error) {
        // Electron wraps the error message; only the main process's explicit corruption marker
        // may trigger quarantine. Disk/permission failures must leave the autosave in place.
        const message = error instanceof Error ? error.message : String(error);
        const marker = 'SAVE_CORRUPT: ';
        const at = message.indexOf(marker);
        if (at >= 0) throw new SaveError('damaged', message.slice(at + marker.length));
        throw error;
      }
    },
    put: (slot, value) => needsSaveParts(value)&&save.writeParts?save.writeParts(slot,encodeSaveParts(value)):save.write(slot, serializeSave(value)),
    remove: (slot) => save.remove(slot),
    list: async () => (await save.list()).sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    // Preserve even damaged/old payloads exactly for recovery and migration backups.
    copy: (from, to) => save.copy(from, to),
  };
}
