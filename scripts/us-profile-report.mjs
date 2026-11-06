/** Read completed V8 CPU profiles without rerunning or modifying simulation. */
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(process.argv[2]??'');
if(!process.argv[2])throw new Error('Pass a completed audit profile directory');
const files=(await fs.readdir(root)).filter(f=>f.endsWith('.cpuprofile'));
if(!files.length)throw new Error('No completed CPU profile yet');
const profiles=[];
for(const file of files){
 const p=JSON.parse(await fs.readFile(path.join(root,file),'utf8')),nodes=new Map(p.nodes.map(n=>[n.id,n])),parents=new Map();
 for(const n of p.nodes)for(const id of n.children??[])parents.set(id,n.id);
 const totals=new Map();let sampledMicroseconds=0;
 const key=n=>JSON.stringify([n.callFrame.url,n.callFrame.lineNumber,n.callFrame.functionName]);
 const get=n=>{const k=key(n);if(!totals.has(k))totals.set(k,{function:n.callFrame.functionName,file:n.callFrame.url,line:n.callFrame.lineNumber+1,selfUs:0,inclusiveUs:0});return totals.get(k);};
 for(let i=0;i<(p.samples??[]).length;i++){
  let id=p.samples[i];const delta=p.timeDeltas?.[i]??0,n=nodes.get(id);if(!n)throw new Error(`Missing sampled node ${id}`);
  sampledMicroseconds+=delta;get(n).selfUs+=delta;const seen=new Set();
  while(id!==undefined){const frame=nodes.get(id),k=key(frame);if(!seen.has(k)){seen.add(k);get(frame).inclusiveUs+=delta;}id=parents.get(id);}
 }
 const rows=[...totals.values()].map(r=>({...r,selfSeconds:r.selfUs/1e6,inclusiveSeconds:r.inclusiveUs/1e6,selfPercent:r.selfUs/Math.max(1,sampledMicroseconds)*100}));
 profiles.push({file,sampledSeconds:sampledMicroseconds/1e6,elapsedSeconds:(p.endTime-p.startTime)/1e6,topSelf:[...rows].sort((a,b)=>b.selfUs-a.selfUs).slice(0,25),topProjectInclusive:rows.filter(r=>r.file.includes('/src/')||r.file.includes('/scripts/')||r.file.includes('/desktop/')).sort((a,b)=>b.inclusiveUs-a.inclusiveUs).slice(0,25)});
}
await fs.writeFile(path.join(root,'profile-summary.json'),JSON.stringify({profiles},null,2));
console.log(JSON.stringify(profiles.map(p=>({file:p.file,sampledSeconds:p.sampledSeconds,topSelf:p.topSelf.slice(0,5),topProjectInclusive:p.topProjectInclusive.slice(0,8)}))));
