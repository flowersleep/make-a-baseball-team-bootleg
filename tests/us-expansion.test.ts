import { describe, it, expect } from 'vitest';
import { automaticExemption, mandatoryProtection, expansionDraft, protect, selectExpansion, type ExpansionCandidate } from '../src/leagues/us/expansion';

const clubs=Array.from({length:30},(_,i)=>`old-${i}`);
const player=(clubId:string,n:number):ExpansionCandidate=>({id:`${clubId}:${n}`,clubId,signedAge:19,professionalSeasons:5,hasMajorExperience:true,majorServiceDays:172,sameClubYears:1,noTrade:false,waivedProtection:false,freeAgent:false});
const pool=clubs.flatMap(c=>Array.from({length:40},(_,i)=>player(c,i)));
describe('approved 30-to-32 expansion draft',()=>{
 it('completes 70 legal selections, expands protection between rounds, and persists the draft through JSON',()=>{
  let draft=expansionDraft(clubs,['user','cpu']);
  for(let round=0;round<3;round++) {
   expect(draft.round).toBe(round);expect(draft.phase).toBe('protection');
   for(const c of clubs) draft=protect(draft,pool,c,Array.from({length:15+3*round},(_,n)=>`${c}:${n}`));
   expect(draft.phase).toBe('picking');
   const picks=round<2?30:10;
   for(let n=0;n<picks;n++) draft=selectExpansion(draft,pool,`${clubs[n]}:${30+round}`,n%2?'cpu':'user');
   draft=JSON.parse(JSON.stringify(draft));
  }
  expect(draft.phase).toBe('complete');
  expect(draft.picks.filter(p=>p.clubId==='user')).toHaveLength(35);
  expect(draft.picks.filter(p=>p.clubId==='cpu')).toHaveLength(35);
  expect(new Set(draft.picks.map(p=>p.playerId)).size).toBe(70);
  for(const round of [0,1,2])expect(new Set(draft.picks.filter(p=>p.round===round).map(p=>p.from)).size).toBe(round===2?10:30);
 });
 it('rejects an illegal selection without changing any state',()=>{
  let d=expansionDraft(clubs,['user','cpu']);
  for(const c of clubs)d=protect(d,pool,c,Array.from({length:15},(_,n)=>`${c}:${n}`));
  d=selectExpansion(d,pool,'old-0:30','user');const before=JSON.stringify(d);
  for(const id of ['old-0:31','old-1:0','missing'])expect(()=>selectExpansion(d,pool,id,'cpu')).toThrow();
  expect(JSON.stringify(d)).toBe(before);
 });
 it('protects young professionals by signing age and respects mandatory rights',()=>{
  const p={...pool[0]!,hasMajorExperience:false,signedAge:18,professionalSeasons:3};
  expect(automaticExemption(p)).toBe(true);
  expect(automaticExemption({...p,signedAge:19})).toBe(false);
  expect(automaticExemption({...p,hasMajorExperience:true})).toBe(false);
  expect(mandatoryProtection({...p,majorServiceDays:1720,sameClubYears:5})).toBe(true);
  expect(mandatoryProtection({...p,noTrade:true,waivedProtection:true})).toBe(false);
  const mandatory=pool.map(p=>p.id==='old-0:39'?{...p,noTrade:true}:p);
  expect(()=>protect(expansionDraft(clubs,['user','cpu']),mandatory,'old-0',[])).toThrow();
 });
 it('refuses removal of previous-round protections',()=>{
  let d=expansionDraft(clubs,['user','cpu']);
  for(const c of clubs)d=protect(d,pool,c,[''+c+':0']);
  for(let n=0;n<30;n++)d=selectExpansion(d,pool,`${clubs[n]}:30`,n%2?'cpu':'user');
  expect(()=>protect(d,pool,'old-0',[])).toThrow();
 });
});
