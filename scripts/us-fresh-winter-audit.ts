/** Continue a freshly generated founding close in one isolated profile.
 * User choices below are audit choices only, using the same source proposals
 * as the earlier separate winter/opening audits. No personal save is edited. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSaveFiles} from '../desktop/save-files.cjs';
import {decodeJSONParts,encodeJSONParts,type JSONParts} from '../desktop/json-parts.mjs';
import {parseSaveValue} from '../src/save/format';
import {makeUSSave} from '../src/leagues/us/save';
import {validUSGameState} from '../src/leagues/us/save-check';
import type {USGameState} from '../src/leagues/us/state';
import {reviewAllUSContracts} from '../src/leagues/us/contract-review';
import {prepareUSLiveWinter} from '../src/leagues/us/live-winter';
import {advanceUSWinterAction,nextUSWinterEvent,type USWinterAction} from '../src/leagues/us/winter-actions';
import {chooseExpansionOrder,automaticProtection,nextExpansionClub,availableExpansionPlayers} from '../src/leagues/us/expansion-session';
import {pickUSLiveExpansion,completeUSLiveExpansion} from '../src/leagues/us/live-expansion';
import {nextUSRule5Club} from '../src/leagues/us/rule5-session';
import {pendingUSMarketRosterJobs} from '../src/leagues/us/live-market-waivers';
import {usRevisableOpeningClubs} from '../src/leagues/us/opening-roster-session';
import {submitUSOffseasonMinorOffer} from '../src/leagues/us/offseason-session';
import {usMinorFAOfferFits} from '../src/leagues/us/minor-free-agency';
import {MINOR_WEEKLY_USD_2026} from '../src/leagues/us/minor-contracts';
import {keepValue} from '../src/league/players';

const source=path.resolve(process.argv[2]??''),root=path.resolve(process.argv[3]??'');
if(!process.argv[2]||!process.argv[3]||source===root)throw new Error('Pass founding parts JSON and a new audit folder');
const hash=async()=>createHash('sha256').update(await fs.readFile(source)).digest('hex'),before=await hash();
const sourceParts=source.endsWith('.mbtsave')
 ?await createSaveFiles(path.dirname(source)).readParts(path.basename(source,'.mbtsave')) as unknown as JSONParts
 :JSON.parse(await fs.readFile(source,'utf8')) as JSONParts;
let s=parseSaveValue(decodeJSONParts(sourceParts)).snapshot!.state as USGameState;
assert.equal(s.phase,'offseason');
// Refuse to overwrite an earlier profile; repeat runs must use another directory.
await fs.mkdir(root);const store=createSaveFiles(root),steps:unknown[]=[];let stop='limit',failure:unknown=null;
const persist=()=>store.writeParts('winter-latest',encodeJSONParts(makeUSSave(s)));
const prepare=(state:USGameState):USGameState=>{
 if(state.phase!=='offseason')throw new Error('Expected a founding offseason');
 return prepareUSLiveWinter(reviewAllUSContracts(state));
};
try{
 s=prepare(s);
 await persist();
 for(let n=0;n<650;n++){
  if(s.phase==='expansion'){
   if(!s.expansion.orderChoice)s={...s,expansion:chooseExpansionOrder(s.expansion,s.expansion.coinWinner,'first')};
   if(s.expansion.draft.phase==='protection')s={...s,expansion:automaticProtection(s.expansion,s.personnel)};
   if(s.expansion.draft.phase==='picking'){
    const current=s,p=availableExpansionPlayers(s.expansion).sort((a,b)=>keepValue(current.personnel.players[b.id]!,current.expansion.year)-keepValue(current.personnel.players[a.id]!,current.expansion.year)||a.id.localeCompare(b.id,'en'))[0];
    assert(p);steps.push({date:s.date,action:'sourceValueExpansionPick',id:p.id,club:nextExpansionClub(s.expansion)});
    s=pickUSLiveExpansion(s,nextExpansionClub(s.expansion)!,p.id);
   }
   if(s.expansion.draft.phase==='complete'){s=completeUSLiveExpansion(s);await persist();}
  }else if(s.phase==='offseason'){
   const w=s.winter!,event=nextUSWinterEvent(s);let action:USWinterAction;
   if(w.qo&&Object.values(w.qo.players).some(p=>p.clubId===s.userClub&&!p.decision)){stop='user-qualifying-offer';break;}
   if(event?.kind==='rule5Protection'&&event.date===s.date&&!w.rule5!.filed.includes(s.userClub)){
    const current=s;action={type:'winter',command:'rule5File',ids:Object.values(w.rule5!.candidates).filter(p=>p.clubId===current.userClub&&!current.personnel.reserve40[current.userClub]!.includes(p.id)&&p.eligible===true).sort((a,b)=>keepValue(current.personnel.players[b.id]!,current.year+1)-keepValue(current.personnel.players[a.id]!,current.year+1)).slice(0,38).map(p=>p.id)};
   }else if(w.rule5&&nextUSRule5Club(w.rule5)===s.userClub)action={type:'winter',command:'rule5Pass'};
   else{
    const market=s.offseason.minorMarket;
    // Existing source-based audit offer, only after the normal winter closes.
    if(w.completedMarket&&market&&!market.closed&&s.personnel.rights[s.userClub]!.length<175&&!Object.values(market.talks).some(t=>!t.signed&&!t.unsigned&&t.offers[s.userClub])){
     const personnel=s.personnel,year=s.year+1;
     for(const id of market.order.filter(id=>!market.talks[id]!.signed&&!market.talks[id]!.unsigned).sort((a,b)=>keepValue(personnel.players[b]!,year)-keepValue(personnel.players[a]!,year)||a.localeCompare(b,'en'))){
      const t=market.talks[id]!,level=t.targetLevels[s.userClub]!,offer={...t.price,level,weeklyUSD:Math.min(8400,MINOR_WEEKLY_USD_2026[level]*2)};
      if(!usMinorFAOfferFits(market,id,s.userClub,offer))continue;
      s={...s,offseason:submitUSOffseasonMinorOffer(s.offseason,id,offer)};steps.push({date:s.date,action:'sourceAuditMinorOffer',id,offer});break;
     }
    }
    const jobs=pendingUSMarketRosterJobs(s),o=s.winter!.opening;
    if(jobs.some(j=>!['waivers','rule5Hold'].includes(j.stage))){stop='required-roster-procedure';break;}
    if(w.completedMarket&&!o&&Object.values(s.personnel.rights).every(ids=>ids.length===175)&&!jobs.length)action={type:'winter',command:'prepareOpening'};
    else if(o?.stage==='review')action={type:'winter',command:'openingRoster',ids:o.plans[s.userClub]!.organizations.MLB};
    else if(o?.stage==='ready'&&!s.winter!.marketBlocks?.length)action={type:'winter',command:'openSeason'};
    else if(usRevisableOpeningClubs(s).includes(s.userClub))action={type:'winter',command:'reviseOpening'};
    else{if(!event){stop='no-next-event';break;}action={type:'winter',command:'advance'};}
   }
   const oldDate=s.date,row={date:s.date,action,event};steps.push(row);console.log(JSON.stringify(row));
   s=advanceUSWinterAction(s,action);
   if(s.date?.slice(0,7)!==oldDate.slice(0,7)||action.command==='openSeason')await persist();
  }else if(s.phase==='regular'||s.phase==='preparation'){stop='opened';break;}
  else throw new Error(`Unexpected phase ${s.phase}`);
  const errors:string[]=[];assert(validUSGameState(s,e=>errors.push(String(e))),JSON.stringify(errors));
 }
}catch(e){stop='failed';failure={message:String(e instanceof Error?e.stack:e),details:(e as {details?:unknown}).details};}
await persist();const loaded=parseSaveValue(decodeJSONParts(await store.readParts('winter-latest') as unknown as JSONParts)).snapshot!.state as USGameState;
assert.equal(loaded.date,s.date);assert.equal(loaded.phase,s.phase);assert.equal(await hash(),before);
const report={checkedAt:new Date().toISOString(),source,sourceSHA256:before,sourceUnchanged:true,root,stop,phase:s.phase,date:s.date,failure,steps,rights:'personnel'in s?Object.fromEntries(Object.entries(s.personnel.rights).map(([c,ids])=>[c,ids.length])):null,fullSeasonComplete:false,auditUserChoices:'Original annual review, source-value expansion picks and 38-player protection, Rule5 pass, source opening roster, existing Minor FA offer proposal. Isolated profile only.'};
await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,steps:steps.length}));if(failure)process.exitCode=1;
