import { k } from '../i18n';
import { createJSONPartsDecoder } from '../../desktop/json-parts.mjs';
import { gzipText, gunzipText, packText, readSaveFile } from './compress';
import { parseSave, parseSaveValue, SaveError, serializeSave, type SaveFile } from './format';
import { encodeSaveParts, needsSaveParts } from './parts';

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const magic = 'MBT-SAVE/3\n';
const damaged = () => new SaveError('damaged', k('save.format.parseSave.9d8aef42'));
async function digest(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))]
    .map(x => x.toString(16).padStart(2, '0')).join('');
}

/** Native MBT-SAVE/3 envelope, also usable as a browser backup. No new save schema. */
export async function exportSaveFile(save: SaveFile): Promise<{ blob: Blob; suffix: string }> {
  if (!needsSaveParts(save)) {
    const text = serializeSave(save), gz = await packText(text);
    return gz ? { blob: new Blob([gz as BlobPart], { type: 'application/gzip' }), suffix: '.json.gz' }
      : { blob: new Blob([text], { type: 'application/json' }), suffix: '.json' };
  }
  const state = save.snapshot?.state as { league?: string; leagueVersion?: string; user?: { teamId: string }; teams?: { id: string; name: string }[];
    userClub?: string; clubs?: { id: string; names: { ko: string; en: string; ja: string } }[] } | undefined;
  const identity = save.format === 'baseball-team-us-save'
    ? { mode: 'american', teamNames: state?.clubs?.find(t => t.id === state.userClub)?.names, spectator: false }
    : { mode: 'korean', team: state?.teams?.find(t => t.id === state.user?.teamId)?.name ?? '', spectator: !state?.user };
  const metadata = encode(JSON.stringify({ version: 1, format: save.format, saveVersion: save.version,
    sim: save.sim, seed: save.seed, savedAt: save.savedAt, name: save.slotMeta?.name ?? null,
    at: save.snapshot?.at ?? null, league: state?.league, leagueVersion: state?.leagueVersion,
    identity }));
  if (metadata.byteLength > 1024 * 1024) throw damaged();
  const frames: BlobPart[] = [encode(metadata.byteLength.toString(16).padStart(8, '0') + '\n') as BlobPart, metadata as BlobPart];
  for (const text of encodeSaveParts(save).parts) {
    const packed = await gzipText(text), size = new Uint8Array(4);
    new DataView(size.buffer).setUint32(0, packed.byteLength);
    frames.push(size, packed as BlobPart);
  }
  const body = new Uint8Array(await new Blob(frames).arrayBuffer());
  return { blob: new Blob([magic + await digest(body) + '\n', body as BlobPart], { type: 'application/octet-stream' }), suffix: '.mbtsave' };
}

/** Ordinary JSON/gzip and the existing desktop envelopes share the same final validator. */
export async function importSaveFile(file: Blob): Promise<SaveFile> {
  const prefix = await file.slice(0, magic.length).text();
  if (!/^MBT-SAVE\/[123]\n$/.test(prefix)) return parseSave(await readSaveFile(file));
  let value: unknown;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const signature = decode(bytes.subarray(magic.length, magic.length + 65));
    const body = bytes.subarray(magic.length + 65);
    if (!/^[a-f0-9]{64}\n$/.test(signature) || signature.slice(0, 64) !== await digest(body)) throw damaged();
    if (prefix === 'MBT-SAVE/1\n') value = JSON.parse(await gunzipText(body));
    else {
      const size = decode(body.subarray(0, 9));
      if (!/^[a-f0-9]{8}\n$/.test(size)) throw damaged();
      const length = Number.parseInt(size.slice(0, 8), 16);
      if (length < 2 || length > 1024 * 1024 || 9 + length >= body.length) throw damaged();
      JSON.parse(decode(body.subarray(9, 9 + length)));
      const payload = body.subarray(9 + length);
      if (prefix === 'MBT-SAVE/2\n') value = JSON.parse(await gunzipText(payload));
      else {
        const decoder = createJSONPartsDecoder();
        let offset = 0, count = 0;
        while (offset < payload.byteLength) {
          if (offset + 4 > payload.byteLength || count++ >= 100_000) throw damaged();
          const frameSize = new DataView(payload.buffer, payload.byteOffset + offset, 4).getUint32(0); offset += 4;
          if (!frameSize || offset + frameSize > payload.byteLength) throw damaged();
          const text = await gunzipText(payload.subarray(offset, offset + frameSize)); offset += frameSize;
          if (text.length > 32 * 1024 * 1024) throw damaged();
          decoder.push(text);
        }
        value = decoder.finish();
      }
    }
  } catch { throw damaged(); }
  return parseSaveValue(value);
}
