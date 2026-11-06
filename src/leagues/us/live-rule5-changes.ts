/** Filed reserve lists are separate from affiliate playing rosters. These
 * adjustments carry dated evidence; they are never re-sorted to hide a player. */
import type {USGameState} from './state';
import {USRuleError} from './types';
import {usLiveRule5Candidate} from './live-rule5-protection';
import {validateUSRule5Session} from './rule5-session';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export function synchronizeUSRule5Lists(s:Winter,exception?:'expansion'):void {
 const r=s.winter?.rule5;if(!r||r.stage==='complete')return;
 const active=new Set(Object.values(s.personnel.rights).flat());
 for(const [id,prior] of Object.entries(r.candidates))if(!active.has(id)){
  for(const p of Object.values(r.protections)){p.major=p.major.filter(v=>v!==id);p.minor=p.minor.filter(v=>v!==id)}
  r.changes.push({date:s.date,id,kind:'removal',fromClub:prior.clubId,toClub:null,reserve:'unprotected'});delete r.candidates[id];
 }
 for(const id of active){
  const c=s.personnel.contracts[id]!,old=r.candidates[id],forty=s.personnel.reserve40[c.clubId]!.includes(id),previousMajor=old?r.protections[old.clubId]!.major.includes(id):false;
  if(old&&old.clubId===c.clubId&&forty===previousMajor){
   // An outright can establish eligibility without changing the already
   // removed40 entry. Preserve that actual transaction's eligibility effect.
   if(old.eligible!==true&&s.winter!.transactions.events.some(e=>e.id===id&&e.kind==='outright'&&e.date>=r.filedOn))r.candidates[id]=usLiveRule5Candidate(s,id);
   continue;
  }
  const transaction=s.winter!.transactions.events.findLast(e=>e.id===id&&e.date>=r.filedOn);
  const freshContract=c.signedOn&&c.signedOn>=r.filedOn;
  if(forty&&!previousMajor&&old&&!freshContract&&transaction?.kind!=='claim'&&exception!=='expansion')throw new USRuleError('roster');
  const previousMinor=old&&old.clubId===c.clubId&&r.protections[c.clubId]!.minor.includes(id);
  for(const p of Object.values(r.protections)){p.major=p.major.filter(v=>v!==id);p.minor=p.minor.filter(v=>v!==id)}
  const reserve=forty?'major':previousMinor?'minor':'unprotected';if(reserve!=='unprotected')r.protections[c.clubId]![reserve].push(id);
  r.candidates[id]=usLiveRule5Candidate(s,id);
  r.changes.push({date:s.date,id,kind:exception==='expansion'?'expansion':'addition',fromClub:old?.clubId??null,toClub:c.clubId,reserve});
 }
 validateUSRule5Session(r);
}
