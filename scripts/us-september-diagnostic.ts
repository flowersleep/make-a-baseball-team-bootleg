import fs from 'node:fs/promises';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {usSeasonView,type USPlayingState} from '../src/leagues/us/state';
import {expandUSSeptemberRoster} from '../src/leagues/us/season-calendar';
import {US_LEVELS} from '../src/leagues/us/player-supply';
import {currentValue,isPitcher} from '../src/league/players';
import {previewUSSeptemberSelection} from '../src/leagues/us/september-selection';
const ref=JSON.parse(await fs.readFile('../audits/us-live-full-season.json','utf8'));
const s=parseSaveValue(decodeJSONParts(await createSaveFiles(ref.root).readParts('season-latest') as unknown as JSONParts)).snapshot!.state as USPlayingState;
const rows=[];
for(const club of s.clubs){
 const view=usSeasonView(s);view.organizations=structuredClone(view.organizations);
 try{expandUSSeptemberRoster(view,club.id,s.date!);}catch(e){rows.push({club:club.id,reason:String(e),active:s.season.organizations[club.id]!.MLB.length,reserve:s.personnel.reserve40[club.id]!.length,levels:Object.fromEntries(US_LEVELS.map(l=>[l,s.season.organizations[club.id]![l].length])),candidates:s.personnel.reserve40[club.id]!.filter(id=>!s.season.organizations[club.id]!.MLB.includes(id)).map(id=>({id,pitcher:isPitcher(s.personnel.players[id]!),value:currentValue(s.personnel.players[id]!),location:US_LEVELS.find(l=>s.season.organizations[club.id]![l].includes(id)),last:s.season.registration.players[id]?.at(-1),injuries:s.personnel.players[id]!.injuries}))});}
}
const previews=[];for(const row of rows)for(const id of s.personnel.rights[row.club]!.filter(id=>!s.personnel.reserve40[row.club]!.includes(id)&&!isPitcher(s.personnel.players[id]!)).sort((a,b)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)).slice(0,3)){
 try{const result=previewUSSeptemberSelection(s,row.club,id);previews.push({id,active:result.organizations[row.club]!.MLB.length});}catch(e){previews.push({id,error:e instanceof Error?e.stack:String(e),budget:s.freeAgency!.session.market!.budgets[row.club],contract:s.personnel.contracts[id]});}
}
const payroll=rows.map(r=>({club:r.club,majorActiveOrGuaranteed:s.personnel.rights[r.club]!.reduce((n,id)=>{const c=s.personnel.contracts[id]!,salary=c.salaries.find(r=>r.year===s.year);return n+(c.kind==='major'&&(c.majorSalaryGuaranteed||s.season.organizations[r.club]!.MLB.includes(id))?salary?.majorUSD??0:0)},0),minorSplitFace:s.personnel.rights[r.club]!.reduce((n,id)=>{const c=s.personnel.contracts[id]!,salary=c.salaries.find(r=>r.year===s.year);return n+(c.kind==='major'&&!c.majorSalaryGuaranteed&&!s.season.organizations[r.club]!.MLB.includes(id)?salary?.minorAnnualUSD??0:0)},0)}));
await fs.writeFile('../audits/us-september-diagnostic.json',JSON.stringify({root:ref.root,date:s.date,rows,previews,payroll},null,2));console.log(JSON.stringify({root:ref.root,date:s.date,payroll}));
