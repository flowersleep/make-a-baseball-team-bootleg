'use strict';
// Isolated portable-disk measurement. Never opens an installed game's saves directory.
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),{constants}=require('node:buffer');
const {createSaveFiles}=require('../desktop/save-files.cjs');
const root=path.resolve(__dirname,'../../audits'),directory=path.join(root,'us-native-large-save-'+Date.now());
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const time=()=>Number(process.hrtime.bigint())/1e6;
let sampledPeakRSS=process.memoryUsage().rss;
const sample=()=>{sampledPeakRSS=Math.max(sampledPeakRSS,process.memoryUsage().rss);};
const timer=setInterval(sample,25),steps=[];
async function measure(name,fn){const start=time(),rssBefore=process.memoryUsage().rss,result=await fn();sample();steps.push({name,milliseconds:Math.round(time()-start),rssBefore,rssAfter:process.memoryUsage().rss,peakRSS:sampledPeakRSS});console.log(JSON.stringify(steps.at(-1)));return result;}
(async()=>{
 const text=await measure('read-input',()=>fs.readFile(path.join(root,'us-founding-offseason-save.json'),'utf8'));
 const inputSHA256=sha(text),bytes=Buffer.byteLength(text),chars=text.length;
 const disk=createSaveFiles(directory);
 await measure('write-auto',()=>disk.write('auto',text));
 await measure('copy-four-slots',async()=>{for(const slot of ['auto-1','auto-2','auto-3','manual-audit'])await disk.copy('auto',slot)});
 const file=path.join(directory,'auto.mbtsave'),packed=await fs.readFile(file),packedSHA256=sha(packed);
 let readSHA256,copyReadSHA256;
 await measure('read-auto',async()=>{const value=await disk.read('auto');readSHA256=sha(value);if(value!==text)throw new Error('Native read differs from input')});
 await measure('read-copy-after-reopen',async()=>{const value=await createSaveFiles(directory).read('auto-1');copyReadSHA256=sha(value);if(copyReadSHA256!==inputSHA256)throw new Error('Copied slot content changed')});
 const listed=await measure('list-five-cold',()=>createSaveFiles(directory).list());
 const repeated=await measure('list-five-repeat',()=>disk.list());
 if(listed.length!==5||JSON.stringify(listed)!==JSON.stringify(repeated)||listed.some(r=>r.seed!=='us-production-history-20261028'))throw new Error('Native metadata list mismatch');
 const compressed=[];for(const slot of listed.map(r=>r.slot)){const data=await fs.readFile(path.join(directory,slot+'.mbtsave'));if(sha(data)!==packedSHA256)throw new Error('Copy changed compressed bytes');compressed.push({slot,bytes:data.byteLength,sha256:sha(data)})}
 const usage=process.resourceUsage(),report={passed:true,directory,node:process.version,architecture:process.arch,inputBytes:bytes,inputCharacters:chars,inputSHA256,readSHA256,copyReadSHA256,compressedBytes:packed.byteLength,compressionRatio:packed.byteLength/bytes,slots:compressed,steps,sampledPeakRSS,resourceMaxRSSBytes:usage.maxRSS*1024,v8MaxStringCharacters:constants.MAX_STRING_LENGTH,stringLimitFraction:chars/constants.MAX_STRING_LENGTH,scope:'Native createSaveFiles only; Electron IPC and UI are not exercised'};
 await fs.writeFile(path.join(root,'us-native-large-save.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>clearInterval(timer));
