import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity} from '../src/leagues/us/identity';
import {createUSEntryEligibility} from '../src/leagues/us/entry-eligibility';
import {draftContracts} from '../src/draftroom';
import {usAmateurSlotUSD} from '../src/leagues/us/amateur-slots';
import {createUSAmateurDraft,pickUSAmateur,offerUSAmateurBonus,finalizeUSAmateurSigning,expireUSAmateurNegotiations,closeUSAmateurDraft,usAmateurDraftPool,availableUSAmateurProspects,checkUSAmateurDraft,type USAmateurProspect,type USAmateurDraftSlot} from '../src/leagues/us/draft-session';
const seed='amateur-session',year=2026;
let prospects:USAmateurProspect[];
const slots:USAmateurDraftSlot[]=Array.from({length:8},(_,i)=>({id:`slot${i+1}`,clubId:i%2?'cpu':'user',round:i+1,overall:i+1,kind:'standard',slotUSD:usAmateurSlotUSD(i+1,i+1),date:i<4?'2026-07-11':'2026-07-12'}));
beforeAll(()=>{
 prospects=developmentClass(seed,year,0).flatMap(player=>{
  const identity=createUSIdentity(seed,player.id),eligibility=createUSEntryEligibility(seed,player,identity,'2026-07-11');
  return eligibility.residency==='draftRegion'?[{player,identity,eligibility,askUSD:'assignedSlot' as const,lateRoundAskUSD:150000,signingDeadline:'2026-07-27',unsignedCompensationEligible:true}]:[];
 }).slice(0,30);
});
const create=()=>createUSAmateurDraft({seed,year,clubs:['user','cpu'],slots,prospects,openedOn:'2026-07-11',ordinaryDeadline:'2026-07-27',negotiationUnitUSD:1});
it('grants negotiation rights without creating ownership, a salary or a professional career',()=>{
 const s=create(),before=JSON.stringify(s),id=prospects[0]!.player.id;
 const picked=pickUSAmateur(s,'user',id,'2026-07-11');
 expect(JSON.stringify(s)).toBe(before);expect(picked.prospects[id]!.player.contract).toBeNull();expect(picked.prospects[id]!.player.teamId).toBeNull();expect(picked.prospects[id]!.player.career).toEqual([]);
 expect(availableUSAmateurProspects(picked)).not.toContain(id);expect(picked.talks[id]!.askUSD).toBe(slots[0]!.slotUSD);expect(checkUSAmateurDraft(picked)).toBe(true);
 expect(()=>pickUSAmateur(picked,'cpu',id,'2026-07-11')).toThrow();expect(()=>pickUSAmateur(s,'cpu',id,'2026-07-11')).toThrow();
});
it('uses original seeded responses and commits accepted dollars/actual signing dates only with cash and room',()=>{
 const candidate=prospects.find(p=>draftContracts.respond({id:p.player.id,intent:p.player.amateur.intent??null},slots[0]!.slotUSD,slots[0]!.slotUSD,'normal',false,`${seed}|us-amateur-bonus|2026|user`).result==='signed')!;
 let s=pickUSAmateur(create(),'user',candidate.player.id,'2026-07-11');
 s=offerUSAmateurBonus(s,'user',candidate.player.id,slots[0]!.slotUSD,'2026-07-15','normal');
 expect(s.talks[candidate.player.id]!.status).toBe('accepted');expect(usAmateurDraftPool(s,'user').chargedUSD).toBe(0);
 const before=JSON.stringify(s),input={availableCashUSD:20_000_000,ownedCount:174,maximumOwned:175,level:'Rookie' as const};
 expect(()=>finalizeUSAmateurSigning(s,'user',candidate.player.id,'2026-07-16',{...input,ownedCount:175})).toThrow();
 expect(()=>finalizeUSAmateurSigning(s,'user',candidate.player.id,'2026-07-16',{...input,availableCashUSD:1})).toThrow();expect(JSON.stringify(s)).toBe(before);
 const a=finalizeUSAmateurSigning(s,'user',candidate.player.id,'2026-07-16',input);
 const b=finalizeUSAmateurSigning(JSON.parse(before),'user',candidate.player.id,'2026-07-16',input);expect(a).toEqual(b);
 expect(a.signing.entry.firstSignedOn).toBe('2026-07-16');expect(a.signing.contract.signedOn).toBe('2026-07-16');expect(a.signing.contract.signingBonusUSD).toBe(slots[0]!.slotUSD);
 expect(a.signing.contract.salaries[0]).toEqual({year:2026,majorUSD:780000,minorWeeklyUSD:710});expect(a.signing.career.service).toEqual([{year:2026,days:0,basis:'recorded'}]);expect(a.signing.career.professionalExperienceSeasons).toEqual([]);
 expect(usAmateurDraftPool(a.session,'user').chargedUSD).toBe(slots[0]!.slotUSD);expect(checkUSAmateurDraft(a.session)).toBe(true);
 expect(()=>finalizeUSAmateurSigning(a.session,'user',candidate.player.id,'2026-07-16',input)).toThrow();
});
it('expires only after each actual deadline, removes unsigned slots and awards only eligible first-three-round compensation',()=>{
 let s=create();
 for(let i=0;i<slots.length;i++)s=pickUSAmateur(s,slots[i]!.clubId,i===7?null:prospects[i]!.player.id,slots[i]!.date);
 const beforeDeadline=expireUSAmateurNegotiations(s,'2026-07-27');expect(beforeDeadline.compensation).toEqual([]);
 const closed=closeUSAmateurDraft(beforeDeadline,'2026-07-28');
 expect(closed.closed).toBe(true);expect(closed.compensation).toHaveLength(3);expect(closed.compensation.map(c=>c.placement)).toEqual([{kind:'overall',overall:2,repeat:false},{kind:'overall',overall:3,repeat:false},{kind:'afterRound3',repeat:false}]);
 expect(usAmateurDraftPool(closed,'user').poolUSD).toBe(0);expect(checkUSAmateurDraft(closed)).toBe(true);
 expect(()=>offerUSAmateurBonus(closed,'user',prospects[0]!.player.id,1_000_000,'2026-07-28','normal')).toThrow();
});
it('preserves an explicit extended college deadline and blocks malformed or duplicate saves',()=>{
 const extended=structuredClone(prospects);extended[0]!.signingDeadline='2027-06-30';extended[0]!.unsignedCompensationEligible=false;
 let s=createUSAmateurDraft({seed,year,clubs:['user','cpu'],slots,prospects:extended,openedOn:'2026-07-11',ordinaryDeadline:'2026-07-27',negotiationUnitUSD:1});
 for(let i=0;i<slots.length;i++)s=pickUSAmateur(s,slots[i]!.clubId,i===0?extended[0]!.player.id:null,slots[i]!.date);
 expect(()=>closeUSAmateurDraft(s,'2026-07-28')).toThrow();
 const closed=closeUSAmateurDraft(s,'2027-07-01');expect(closed.compensation).toEqual([]);expect(checkUSAmateurDraft(closed)).toBe(true);
 const corrupt=structuredClone(closed);corrupt.picks[1]!.playerId=extended[0]!.player.id;expect(checkUSAmateurDraft(corrupt)).toBe(false);
 expect(()=>pickUSAmateur(create(),'user',null,'2026-07-12')).toThrow();
});
it('rejects forged accepted amounts, negotiation paths and compensation placements at save boundaries',()=>{
 const candidate=prospects.find(p=>draftContracts.respond({id:p.player.id,intent:p.player.amateur.intent??null},slots[0]!.slotUSD,slots[0]!.slotUSD,'normal',false,`${seed}|us-amateur-bonus|2026|user`).result==='signed')!;
 let s=offerUSAmateurBonus(pickUSAmateur(create(),'user',candidate.player.id,'2026-07-11'),'user',candidate.player.id,slots[0]!.slotUSD,'2026-07-11','normal');
 const forged=structuredClone(s);forged.talks[candidate.player.id]!.acceptedUSD=1;expect(checkUSAmateurDraft(forged)).toBe(false);
 const falseCounter=structuredClone(s);falseCounter.talks[candidate.player.id]!.status='counter';expect(checkUSAmateurDraft(falseCounter)).toBe(false);
 s=expireUSAmateurNegotiations(s,'2026-07-28');expect(checkUSAmateurDraft(s)).toBe(true);
 const wrongPlace=structuredClone(s);wrongPlace.compensation[0]!.placement={kind:'overall',overall:1,repeat:false};expect(checkUSAmateurDraft(wrongPlace)).toBe(false);
 const missing=structuredClone(s);missing.compensation=[];expect(checkUSAmateurDraft(missing)).toBe(false);
});
