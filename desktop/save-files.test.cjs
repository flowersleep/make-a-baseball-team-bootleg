const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createSaveFiles} = require('./save-files.cjs');
const crypto = require('node:crypto'),zlib=require('node:zlib');
const workspace = path.resolve(__dirname, '../../native-save-tests');
test('v3 chunked JSON survives restart/copy and rejects incomplete frames without replacing an old save',async()=>{
 const {encodeJSONParts,decodeJSONParts}=await import('./json-parts.mjs');
 const directory=path.join(workspace,crypto.randomUUID()),store=createSaveFiles(directory),value=JSON.parse(data('chunked'));
 value.snapshot.rows=Array.from({length:100},(_,i)=>({i,text:'가・日'.repeat(300)}));const bundle=encodeJSONParts(value,1024);
 await store.writeParts('auto',bundle);const original=await fs.readFile(path.join(directory,'auto.mbtsave'));assert.equal(original.subarray(0,11).toString(),'MBT-SAVE/3\n');
 assert.deepEqual(decodeJSONParts(await createSaveFiles(directory).readParts('auto')),value);assert.equal((await store.list())[0].seed,'chunked');
 await store.copy('auto','backup');assert.deepEqual(await fs.readFile(path.join(directory,'backup.mbtsave')),original);
 await assert.rejects(store.writeParts('auto',{version:1,parts:['{}']}));assert.deepEqual(await fs.readFile(path.join(directory,'auto.mbtsave')),original);
 const rename=fs.rename;fs.rename=async()=>{throw new Error('disk full')};
 try{await assert.rejects(store.writeParts('auto',bundle),/disk full/)}finally{fs.rename=rename}
 assert.deepEqual(await fs.readFile(path.join(directory,'auto.mbtsave')),original);
 const truncated=original.subarray(0,-3),body=truncated.subarray(76),header=Buffer.from('MBT-SAVE/3\n'+crypto.createHash('sha256').update(body).digest('hex')+'\n');
 await fs.writeFile(path.join(directory,'auto.mbtsave'),Buffer.concat([header,body]));await assert.rejects(store.readParts('auto'),/SAVE_CORRUPT/);
 await store.write('legacy',data('old'));assert.equal(await store.readParts('legacy'),await store.read('legacy'));
});
function data(seed) { return JSON.stringify({seed,savedAt:new Date().toISOString(),snapshot:{example:'원문 그대로'}}); }
test('portable saves: restart, queued writes, backup, corruption and traversal', async () => {
  const directory=path.join(workspace, require('node:crypto').randomUUID());
  const store=createSaveFiles(directory), first=data('alpha');
  await store.write('auto',first);
  assert.equal(await createSaveFiles(directory).read('auto'),first);
  await store.copy('auto','auto-1');
  await Promise.all([store.write('auto',data('beta')),store.write('auto',data('gamma'))]);
  assert.equal(JSON.parse(await store.read('auto')).seed,'gamma');
  assert.equal(await store.read('auto-1'),first);
  await assert.rejects(store.write('../escape',first));
  await assert.rejects(store.write('auto','not json'));
  assert.equal(JSON.parse(await store.read('auto')).seed,'gamma');
  const file=path.join(directory,'auto.mbtsave');
  const bytes=await fs.readFile(file); bytes[bytes.length-4]^=1; await fs.writeFile(file,bytes);
  await assert.rejects(store.read('auto'),/손상/);
  assert.ok((await store.list()).some(x=>x.slot==='auto'));
  await store.copy('auto','auto-damaged');
  assert.deepEqual(await fs.readFile(path.join(directory,'auto-damaged.mbtsave')),bytes);
  await store.copy('auto-1','auto');
  assert.equal(await store.read('auto'),first);
  await store.remove('auto-damaged');
  assert.equal(await store.read('auto-damaged'),null);
  assert.ok((await fs.readdir(directory)).every(x=>!x.endsWith('.tmp')));
});

test('v2 lists only checksum-bound metadata and a failed durable rename preserves the old slot', async () => {
  const directory=path.join(workspace,crypto.randomUUID()),store=createSaveFiles(directory);
  const text=JSON.stringify({format:'kbo-expansion-save',version:1,sim:'test',seed:'old',savedAt:'2026-10-28T00:00:00Z',snapshot:{at:{year:2026,phase:'offseason'},state:{padding:'x'.repeat(2_000_000)}},slotMeta:{name:'보관'}});
  await store.write('auto',text);const original=await fs.readFile(path.join(directory,'auto.mbtsave'));
  assert.equal(original.subarray(0,11).toString(),'MBT-SAVE/2\n');
  const sizes=[],parse=JSON.parse;JSON.parse=(value,...args)=>{sizes.push(value.length);return parse(value,...args)};
  try{const rows=await createSaveFiles(directory).list();assert.equal(rows[0].catalog.name,'보관');assert.equal(rows[0].catalog.at.year,2026)}finally{JSON.parse=parse}
  assert.ok(sizes.length>0&&sizes.every(n=>n<2000));
  const rename=fs.rename;fs.rename=async()=>{const e=new Error('disk full');e.code='ENOSPC';throw e};
  try{await assert.rejects(store.write('auto',text.replace('"seed":"old"','"seed":"new"')),/disk full/)}finally{fs.rename=rename}
  assert.deepEqual(await fs.readFile(path.join(directory,'auto.mbtsave')),original);assert.equal(await store.read('auto'),text);
  assert.ok((await fs.readdir(directory)).every(name=>!name.endsWith('.tmp')));
  const damaged=Buffer.from(original);damaged[90]^=1;await fs.writeFile(path.join(directory,'auto.mbtsave'),damaged);
  await assert.rejects(store.read('auto'),/SAVE_CORRUPT/);assert.match((await store.list())[0].problem,/SAVE_CORRUPT/);
  await store.copy('auto','damaged-copy');assert.deepEqual(await fs.readFile(path.join(directory,'damaged-copy.mbtsave')),damaged);
});

test('v1 remains readable and its small metadata cache is invalidated by a file stat change', async () => {
  const directory=path.join(workspace,crypto.randomUUID()),store=createSaveFiles(directory),file=path.join(directory,'auto.mbtsave');await fs.mkdir(directory,{recursive:true});
  const legacy=seed=>{const payload=zlib.gzipSync(Buffer.from(data(seed)));return Buffer.concat([Buffer.from('MBT-SAVE/1\n'+crypto.createHash('sha256').update(payload).digest('hex')+'\n'),payload])};
  await fs.writeFile(file,legacy('legacy-a'));assert.equal((await store.list())[0].seed,'legacy-a');
  const read=fs.readFile;let rawReads=0;fs.readFile=async(...args)=>{if(args[0]===file)rawReads++;return read(...args)};
  try{assert.equal((await store.list())[0].seed,'legacy-a');assert.equal(rawReads,0)}finally{fs.readFile=read}
  await fs.writeFile(file,legacy('legacy-b'));await fs.utimes(file,new Date(),new Date(Date.now()+1000));
  assert.equal((await store.list())[0].seed,'legacy-b');assert.equal(JSON.parse(await createSaveFiles(directory).read('auto')).seed,'legacy-b');
});
