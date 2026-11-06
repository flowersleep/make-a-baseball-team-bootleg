'use strict';
// Portable disk storage. Game schemas and migrations stay in src/save/format.ts.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const MAGIC_V1 = 'MBT-SAVE/1\n';
const MAGIC_V2 = 'MBT-SAVE/2\n';
const MAGIC_V3 = 'MBT-SAVE/3\n';
const jsonParts = import('./json-parts.mjs');
const MAX_METADATA = 1024 * 1024;
const SUFFIX = '.mbtsave';
// A stable prefix survives Electron IPC error serialization; I/O errors keep their original identity.
const corrupt = message => new Error('SAVE_CORRUPT: ' + message);
function slotName(slot) {
  if (typeof slot !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(slot)) throw new Error('잘못된 저장 슬롯입니다.');
  return slot + SUFFIX;
}
/** Display data is derived from the same parsed plaintext that is being written.
 * Its checksum shares the envelope with the payload; it never grants load validity. */
function metadataOf(save) {
  const state=save.snapshot?.state, american=save.format==='baseball-team-us-save';
  const profile=!american&&state?.league&&state.league!=='kbo'?{league:state.league,leagueVersion:state.leagueVersion}:{};
  let identity={mode:'unknown',team:'',spectator:false};
  if(american){
    const club=Array.isArray(state?.clubs)?state.clubs.find(c=>c?.id===state.userClub):null;
    if(club?.names&&['ko','en','ja'].every(locale=>typeof club.names[locale]==='string'))identity={mode:'american',teamNames:{ko:club.names.ko,en:club.names.en,ja:club.names.ja},spectator:false};
  }else if(save.format==='kbo-expansion-save'){
    identity={mode:'korean',team:state?.user&&Array.isArray(state.teams)?String(state.teams.find(t=>t?.id===state.user.teamId)?.name??''):'',spectator:!state?.user};
  }
  return {version:1,...profile,format:typeof save.format==='string'?save.format:'',saveVersion:save.version,sim:typeof save.sim==='string'?save.sim:'',seed:save.seed,savedAt:save.savedAt,name:typeof save.slotMeta?.name==='string'?save.slotMeta.name:null,at:Number.isSafeInteger(save.snapshot?.at?.year)&&typeof save.snapshot.at.phase==='string'?{year:save.snapshot.at.year,phase:save.snapshot.at.phase}:null,identity};
}
function validMetadata(value) {
  const id=value?.identity;
  return value?.version===1&&(value.league===undefined||typeof value.league==='string')&&(value.leagueVersion===undefined||typeof value.leagueVersion==='string')&&typeof value.format==='string'&&typeof value.sim==='string'&&typeof value.seed==='string'&&typeof value.savedAt==='string'&&(value.name===null||typeof value.name==='string')&&(value.at===null||Number.isSafeInteger(value.at?.year)&&typeof value.at.phase==='string')&&id&&['unknown','korean','american'].includes(id.mode)&&typeof id.spectator==='boolean'&&(id.mode==='american'?id.teamNames&&['ko','en','ja'].every(locale=>typeof id.teamNames[locale]==='string'):typeof id.team==='string');
}
function createSaveFiles(directory) {
  const root = path.resolve(directory);
  let queue = Promise.resolve();
  const legacyMetadata = new Map();
  const stamp = stat => `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.ino}`;
  const serial = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => undefined);
    return task;
  };
  const target = (slot) => path.join(root, slotName(slot));
  async function raw(slot) {
    try { return await fs.readFile(target(slot)); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  function envelope(bytes) {
    if(!Buffer.isBuffer(bytes))throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    const magic=bytes.subarray(0,MAGIC_V2.length).toString('ascii');
    if(magic!==MAGIC_V1&&magic!==MAGIC_V2&&magic!==MAGIC_V3)throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    const header=bytes.subarray(magic.length,magic.length+65).toString('ascii'),body=bytes.subarray(magic.length+65);
    if(!/^[0-9a-f]{64}\n$/.test(header))throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    if(header.slice(0,64)!==crypto.createHash('sha256').update(body).digest('hex'))throw corrupt('저장 파일이 손상되었습니다. 백업에서 복구해 주세요.');
    if(magic===MAGIC_V1)return {payload:body,catalog:null};
    const size=body.subarray(0,9).toString('ascii');
    if(!/^[0-9a-f]{8}\n$/.test(size))throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    const length=Number.parseInt(size.slice(0,8),16);if(length<2||length>MAX_METADATA||body.length<=9+length)throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    let catalog;try{catalog=JSON.parse(body.subarray(9,9+length).toString('utf8'))}catch{throw corrupt('저장 파일 형식을 확인할 수 없습니다.')}
    if(!validMetadata(catalog))throw corrupt('저장 파일 형식을 확인할 수 없습니다.');
    return {payload:body.subarray(9+length),catalog,chunked:magic===MAGIC_V3};
  }
  async function unpack(parts) {
    if(parts.chunked)throw new Error('SAVE_REQUIRES_PARTS');
    try { return (await gunzip(parts.payload)).toString('utf8'); }
    catch { throw corrupt('저장 파일 압축 데이터가 손상되었습니다. 백업에서 복구해 주세요.'); }
  }
  async function replace(slot, bytes) {
    const file = target(slot);
    await fs.mkdir(root, { recursive: true });
    const temporary = file + '.' + crypto.randomUUID() + '.tmp';
    let handle;
    try {
      handle = await fs.open(temporary, 'wx');
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close(); handle = null;
      // Rename replaces an existing slot only after a complete durable temp file exists.
      await fs.rename(temporary, file);
    } finally {
      if (handle) await handle.close().catch(() => undefined);
      await fs.unlink(temporary).catch(() => undefined);
    }
  }
  return {
    directory: root,
    readParts: slot => serial(async()=>{
      const bytes=await raw(slot);if(!bytes)return null;const parts=envelope(bytes);
      if(!parts.chunked)return unpack(parts);
      const records=[];let offset=0;
      try{
        while(offset<parts.payload.length){
          if(offset+4>parts.payload.length||records.length>=100000)throw new Error('frame');
          const size=parts.payload.readUInt32BE(offset);offset+=4;
          if(size<1||offset+size>parts.payload.length)throw new Error('frame');
          const plain=await gunzip(parts.payload.subarray(offset,offset+size),{maxOutputLength:128*1024*1024});
          records.push(plain.toString('utf8'));offset+=size;
        }
        if(!records.length)throw new Error('empty');return {version:1,parts:records};
      }catch{throw corrupt('저장 파일 압축 데이터가 손상되었습니다. 백업에서 복구해 주세요.');}
    }),
    writeParts: (slot,bundle) => serial(async()=>{
      slotName(slot);const {decodeJSONParts}=await jsonParts,save=decodeJSONParts(bundle);
      if(!save||typeof save.seed!=='string'||typeof save.savedAt!=='string')throw new Error('저장 데이터에 필수 정보가 없습니다.');
      const metadata=Buffer.from(JSON.stringify(metadataOf(save)),'utf8');
      if(metadata.length>MAX_METADATA)throw new Error('저장 목록 정보가 너무 큽니다.');
      const frames=[Buffer.from(metadata.length.toString(16).padStart(8,'0')+'\n'),metadata];
      for(const text of bundle.parts){const packed=await gzip(Buffer.from(text,'utf8')),size=Buffer.alloc(4);size.writeUInt32BE(packed.length);frames.push(size,packed);}
      const body=Buffer.concat(frames),digest=crypto.createHash('sha256').update(body).digest('hex');
      await replace(slot,Buffer.concat([Buffer.from(MAGIC_V3+digest+'\n'),body]));legacyMetadata.delete(slot);
    }),
    read: slot => serial(async () => {
      let before;try{before=await fs.stat(target(slot))}catch(error){if(error.code==='ENOENT')return null;throw error}
      const bytes=await raw(slot);if(!bytes)return null;const parts=envelope(bytes),text=await unpack(parts);
      // Legacy payloads have no embedded display metadata. Cache only this small
      // projection after their first parse, and invalidate it on any stat change.
      if(!parts.catalog){try{const after=await fs.stat(target(slot));if(stamp(before)===stamp(after))legacyMetadata.set(slot,{stamp:stamp(after),catalog:metadataOf(JSON.parse(text))});else legacyMetadata.delete(slot)}catch{legacyMetadata.delete(slot)}}
      return text;
    }),
    write: (slot, text) => serial(async () => {
      slotName(slot);
      if (typeof text !== 'string') throw new Error('저장 데이터가 올바르지 않습니다.');
      const save = JSON.parse(text);
      if (!save || typeof save.seed !== 'string' || typeof save.savedAt !== 'string') throw new Error('저장 데이터에 필수 정보가 없습니다.');
      const metadata=Buffer.from(JSON.stringify(metadataOf(save)),'utf8'),payload = await gzip(Buffer.from(text, 'utf8'));
      // Very large legacy labels/seeds remain saveable without truncating their data.
      const body=metadata.length<=MAX_METADATA?Buffer.concat([Buffer.from(metadata.length.toString(16).padStart(8,'0')+'\n'),metadata,payload]):payload;
      const magic=metadata.length<=MAX_METADATA?MAGIC_V2:MAGIC_V1,digest = crypto.createHash('sha256').update(body).digest('hex');
      await replace(slot, Buffer.concat([Buffer.from(magic + digest + '\n'), body]));legacyMetadata.delete(slot);
    }),
    remove: slot => serial(async () => { await fs.unlink(target(slot)).catch(e => { if (e.code !== 'ENOENT') throw e; });legacyMetadata.delete(slot); }),
    copy: (from, to) => serial(async () => { slotName(to); const bytes = await raw(from); if (bytes) await replace(to, bytes);legacyMetadata.delete(to); }),
    list: () => serial(async () => {
      let files;
      try { files = await fs.readdir(root); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
      const rows = [];
      for (const name of files.filter(n => n.endsWith(SUFFIX))) {
        const slot = name.slice(0, -SUFFIX.length);
        if (!/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(slot)) continue;
        try {
          const stat=await fs.stat(target(slot)),cached=legacyMetadata.get(slot);let catalog;
          if(cached?.stamp===stamp(stat))catalog=cached.catalog;
          else{
            const parts=envelope(await raw(slot));catalog=parts.catalog;
            if(!catalog){catalog=metadataOf(JSON.parse(await unpack(parts)));legacyMetadata.set(slot,{stamp:stamp(stat),catalog})}
          }
          rows.push({ slot, seed: String(catalog.seed || ''), savedAt: String(catalog.savedAt || ''),catalog });
        } catch (error) {
          legacyMetadata.delete(slot);
          // Keep corrupt slots visible to the existing source recovery interface.
          let stat;try{stat=await fs.stat(target(slot))}catch(e){if(e.code==='ENOENT')continue;throw e}
          rows.push({ slot, seed: '', savedAt: stat.mtime.toISOString(),problem:String(error?.message||error) });
        }
      }
      return rows.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    }),
  };
}
module.exports = { createSaveFiles, slotName };
