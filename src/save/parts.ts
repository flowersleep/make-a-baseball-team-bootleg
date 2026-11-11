import { decodeJSONParts, encodeJSONParts, type JSONParts } from '../../desktop/json-parts.mjs';
import { k } from '../i18n';
import { parseSaveValue, SaveError, type SaveFile } from './format';

/** Reuse the existing portable codec; the game save schema and simulation version stay unchanged. */
export function needsSaveParts(save: SaveFile): boolean {
  return save.format === 'baseball-team-us-save' ||
    (save.snapshot?.state as { league?: string } | undefined)?.league === 'mlb';
}

export function encodeSaveParts(save: SaveFile): JSONParts {
  const { migratedProfileFrom: _readNotice, ...persisted } = save;
  return encodeJSONParts(persisted);
}

export function parseSaveParts(parts: JSONParts): SaveFile {
  let value: unknown;
  try { value = decodeJSONParts(parts); }
  catch { throw new SaveError('damaged', k('save.format.parseSave.9d8aef42')); }
  return parseSaveValue(value);
}
