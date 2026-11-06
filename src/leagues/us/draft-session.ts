/** Saved live amateur selection and negotiation state. Selection grants negotiation
 * rights only. A caller commits accepted contracts with ownership, cash and entry records.
 * Candidate supply, demands and any exceptional eligibility are explicit inputs. */
import {draftContracts,type Difficulty,type Intent} from '../../draftroom';
import type {Player} from '../../model/types';
import {futureValue,currentValue} from '../../league/players';
import type {USIdentity} from './identity';
import {entryQualificationsMet,type USEntryEligibility} from './entry-eligibility';
import {prepareUSFirstEntry,type USFirstEntryRecord} from './entry-record';
import {assessUSDraftPool,type USDraftPoolAssessment,type USDraftPoolPick} from './amateur-rules';
import {usAmateurSlotUSD} from './amateur-slots';
import {validISODate} from './calendar';
import {USRuleError,type MinorLevel} from './types';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {mayReselectUSUnsignedProspect} from './amateur-deadlines';
import type {USDContract,USProfessionalRecord} from './personnel';

export type USDraftPickKind='standard'|'ppi'|'qo'|'cbA'|'cbB'|'unsignedComp'|'forfeitureAward';
export interface USAmateurDraftSlot {id:string;clubId:string;round:number;overall:number;kind:USDraftPickKind;slotUSD:number;date:string}
export interface USAmateurProspect {
 player:Player;identity:USIdentity;eligibility:USEntryEligibility;askUSD:number|'assignedSlot';lateRoundAskUSD?:number;
 /** N1 clears public biography intent; retain the source negotiation trait separately. */
 negotiationIntent?:Intent;
 /** Official college-exhaustion / other exceptions must already have a documented deadline. */
 signingDeadline:string;
 /** An ordinary medical-clear prospect qualifies; failed/unknown medical facts need their own legal review. */
 unsignedCompensationEligible:boolean;
 priorSelectingClubs?:string[];reselectionConsentedClubs?:string[];
}
export interface USDraftNegotiation {
 slotId:string;playerId:string;selectedOn:string;status:'selected'|'counter'|'accepted'|'signed'|'refused'|'expired';
 askUSD:number;offers:{date:string;offerUSD:number;result:'signed'|'counter'|'refused';counterUSD?:number;basis?:'sourceCPU-slot'}[];
 acceptedUSD?:number;signedOn?:string;
}
export interface USUnsignedDraftCompensation {
 id:string;clubId:string;sourceDraftYear:number;sourceSlotId:string;sourceOverall:number;
 placement:{kind:'overall';overall:number;repeat:boolean}|{kind:'afterRound3';repeat:boolean};
}
export interface USAmateurDraftSession {
 version:1;seed:string;year:number;clubs:string[];slots:USAmateurDraftSlot[];prospects:Record<string,USAmateurProspect>;
 next:number;picks:{slotId:string;playerId:string|null;date:string}[];talks:Record<string,USDraftNegotiation>;
 clockDate:string;closed:boolean;ordinaryDeadline:string;compensation:USUnsignedDraftCompensation[];
 /** Currency unit for the original response's rounding only; acceptance probabilities use unchanged ratios. */
 negotiationUnitUSD:number;
}
export interface CreateUSAmateurDraftInput {
 seed:string;year:number;clubs:string[];slots:USAmateurDraftSlot[];prospects:USAmateurProspect[];
 openedOn:string;ordinaryDeadline:string;negotiationUnitUSD:number;
}
const amount=(v:number)=>{if(!Number.isSafeInteger(v)||v<0)throw new USRuleError('contract');return v};
const kinds:USDraftPickKind[]=['standard','ppi','qo','cbA','cbB','unsignedComp','forfeitureAward'];
function atDate(s:USAmateurDraftSession,date:string):void {
 if(s.closed||!validISODate(date)||date<s.clockDate)throw new USRuleError('calendar');
}
export function createUSAmateurDraft(input:CreateUSAmateurDraftInput):USAmateurDraftSession {
 const {seed,year,clubs,slots,prospects,openedOn,ordinaryDeadline,negotiationUnitUSD}=input;
 if(!seed||!Number.isSafeInteger(year)||!validISODate(openedOn)||!validISODate(ordinaryDeadline)||Number(openedOn.slice(0,4))!==year||ordinaryDeadline<openedOn||!clubs.length||new Set(clubs).size!==clubs.length||clubs.some(c=>!c)||!slots.length||!Number.isSafeInteger(negotiationUnitUSD)||negotiationUnitUSD<1)throw new USRuleError('draftState');
 if(new Set(slots.map(x=>x.id)).size!==slots.length||slots.some((x,i)=>!x.id||!clubs.includes(x.clubId)||!kinds.includes(x.kind)||x.overall!==i+1||!validISODate(x.date)||x.date<openedOn||x.date>ordinaryDeadline||i>0&&x.date<slots[i-1]!.date||x.slotUSD!==usAmateurSlotUSD(x.overall,x.round)))throw new USRuleError('draftState');
 const ids=new Set<string>();
 for(const p of prospects){
  if(ids.has(p.player.id)||!p.player.id||p.player.teamId||p.player.contract||p.player.career.length||!['amateur','freeAgent'].includes(p.player.status)||p.eligibility.residency!=='draftRegion'||!entryQualificationsMet(p.eligibility,p.player.birthday)||p.eligibility.assessedOn>openedOn||!validISODate(p.signingDeadline)||p.signingDeadline<ordinaryDeadline||typeof p.unsignedCompensationEligible!=='boolean')throw new USRuleError('contract');
  if(p.askUSD==='assignedSlot'){if(p.lateRoundAskUSD===undefined||amount(p.lateRoundAskUSD)===0)throw new USRuleError('contract')}
  else if(amount(p.askUSD)===0)throw new USRuleError('contract');
  if(p.priorSelectingClubs!==undefined&&(!Array.isArray(p.priorSelectingClubs)||new Set(p.priorSelectingClubs).size!==p.priorSelectingClubs.length||p.priorSelectingClubs.some(c=>!clubs.includes(c)))||p.reselectionConsentedClubs!==undefined&&(!Array.isArray(p.reselectionConsentedClubs)||new Set(p.reselectionConsentedClubs).size!==p.reselectionConsentedClubs.length||p.reselectionConsentedClubs.some(c=>!p.priorSelectingClubs?.includes(c))))throw new USRuleError('draftState');
  ids.add(p.player.id);
 }
 return {version:1,seed,year,clubs:[...clubs],slots:structuredClone(slots),prospects:Object.fromEntries(prospects.map(p=>[p.player.id,structuredClone(p)])),next:0,picks:[],talks:{},clockDate:openedOn,closed:false,ordinaryDeadline,compensation:[],negotiationUnitUSD};
}
export function nextUSAmateurDraftSlot(s:USAmateurDraftSession):USAmateurDraftSlot|null {return s.closed?null:s.slots[s.next]??null}
export function availableUSAmateurProspects(s:USAmateurDraftSession,clubId=s.slots[s.next]?.clubId):string[] {
 const selected=new Set(s.picks.flatMap(p=>p.playerId?[p.playerId]:[]));
 return Object.keys(s.prospects).filter(id=>!selected.has(id)&&(!clubId||mayReselectUSUnsignedProspect(s.prospects[id]!.priorSelectingClubs??[],clubId,s.prospects[id]!.reselectionConsentedClubs??[])));
}
/** CPU uses public values only. Roster-role preferences may be provided by the caller;
 * this exported basic selector never consults hidden potential or forces a contract. */
export function chooseUSAmateurProspect(s:USAmateurDraftSession):string|null {
 return availableUSAmateurProspects(s).sort((a,b)=>futureValue(s.prospects[b]!.player)-futureValue(s.prospects[a]!.player)||currentValue(s.prospects[b]!.player)-currentValue(s.prospects[a]!.player)||a.localeCompare(b,'en'))[0]??null;
}
export function pickUSAmateur(s:USAmateurDraftSession,clubId:string,playerId:string|null,date:string):USAmateurDraftSession {
 atDate(s,date);const slot=nextUSAmateurDraftSlot(s);
 if(!slot||slot.clubId!==clubId||slot.date!==date||playerId!==null&&!availableUSAmateurProspects(s).includes(playerId))throw new USRuleError('draftPick');
 const next={...s,next:s.next+1,clockDate:date,picks:[...s.picks,{slotId:slot.id,playerId,date}],talks:{...s.talks}};
 if(playerId){const p=s.prospects[playerId]!,askUSD=p.askUSD==='assignedSlot'?(slot.round<=10?slot.slotUSD:p.lateRoundAskUSD!):p.askUSD;next.talks[playerId]={slotId:slot.id,playerId,selectedOn:date,status:'selected',askUSD,offers:[]}}
 return next;
}
function talkAt(s:USAmateurDraftSession,clubId:string,playerId:string,date:string):{talk:USDraftNegotiation;slot:USAmateurDraftSlot;prospect:USAmateurProspect} {
 atDate(s,date);const talk=s.talks[playerId],prospect=s.prospects[playerId],slot=s.slots.find(p=>p.id===talk?.slotId);
 if(!talk||!prospect||!slot||slot.clubId!==clubId||date<talk.selectedOn||date>prospect.signingDeadline)throw new USRuleError('contract');
 return {talk,slot,prospect};
}
/** The original CPU pays the slot directly; only the user's club runs the
 * amateur negotiation response. Ownership still needs the ordinary cash/room gate. */
export function acceptUSCPUAmateurDemand(s:USAmateurDraftSession,clubId:string,playerId:string,date:string):USAmateurDraftSession {
 const {talk}=talkAt(s,clubId,playerId,date);if(talk.status!=='selected'||talk.offers.length)throw new USRuleError('contract');
 return {...s,clockDate:date,talks:{...s.talks,[playerId]:{...talk,status:'accepted',acceptedUSD:talk.askUSD,offers:[{date,offerUSD:talk.askUSD,result:'signed',basis:'sourceCPU-slot'}]}}};
}
/** Original first-offer response followed by its existing final-counter rule. Currency
 * units are explicit; no KRW slot formula or hidden favorite-team discount is introduced. */
export function offerUSAmateurBonus(s:USAmateurDraftSession,clubId:string,playerId:string,offerUSD:number,date:string,difficulty:Difficulty):USAmateurDraftSession {
 amount(offerUSD);if(!['easy','normal','hard'].includes(difficulty))throw new USRuleError('contract');
 const {talk,prospect}=talkAt(s,clubId,playerId,date);
 if(!['selected','counter'].includes(talk.status))throw new USRuleError('contract');
 const unit=s.negotiationUnitUSD,intent=Object.hasOwn(prospect,'negotiationIntent')?prospect.negotiationIntent!:(prospect.player.amateur.intent??null) as Intent;
 const response=talk.status==='counter'?{result:offerUSD>=talk.askUSD?'signed' as const:'refused' as const}:offerUSD===0?{result:'refused' as const}:draftContracts.respond({id:playerId,intent},offerUSD/unit,talk.askUSD/unit,difficulty,false,`${s.seed}|us-amateur-bonus|${s.year}|${clubId}`);
 const counterUSD=response.result==='counter'?Math.round(response.counter!*unit):undefined;
 if(counterUSD!==undefined&&(!Number.isSafeInteger(counterUSD)||counterUSD<1))throw new USRuleError('contract');
 const acceptedUSD=response.result==='signed'?(talk.status==='counter'?talk.askUSD:offerUSD):undefined;
 const updated:USDraftNegotiation={...talk,askUSD:counterUSD??talk.askUSD,status:response.result==='signed'?'accepted':response.result,offers:[...talk.offers,{date,offerUSD,result:response.result,...(counterUSD!==undefined?{counterUSD}:{})}],...(acceptedUSD!==undefined?{acceptedUSD}:{})};
 return {...s,clockDate:date,talks:{...s.talks,[playerId]:updated}};
}
export function usAmateurDraftPool(s:USAmateurDraftSession,clubId:string):USDraftPoolAssessment {
 if(!s.clubs.includes(clubId))throw new USRuleError('clubs');
 const picks:USDraftPoolPick[]=s.slots.filter(p=>p.clubId===clubId).map(slot=>{
  const pick=s.picks.find(p=>p.slotId===slot.id),talk=pick?.playerId?s.talks[pick.playerId]:undefined;
  return {id:slot.id,round:slot.round,slotUSD:slot.slotUSD,outcome:!pick?'pending':!pick.playerId?'passed':talk?.status==='signed'?'signed':talk?.status==='expired'?'unsigned':'pending',...(talk?.status==='signed'?{bonusUSD:talk.acceptedUSD!}:{})};
 });return assessUSDraftPool(picks);
}
export interface USAmateurSigning {
 player:Player;identity:USIdentity;career:USProfessionalRecord;contract:USDContract;entry:USFirstEntryRecord;slot:USAmateurDraftSlot;bonusUSD:number;level:MinorLevel;
}
/** The caller supplies live cash and roster room and commits this result atomically with
 * personnel/annual book/entry ledger. An accepted offer alone never creates a player contract. */
export function finalizeUSAmateurSigning(s:USAmateurDraftSession,clubId:string,playerId:string,date:string,input:{availableCashUSD:number;ownedCount:number;maximumOwned:number;level:MinorLevel}):{session:USAmateurDraftSession;signing:USAmateurSigning} {
 const {talk,slot,prospect}=talkAt(s,clubId,playerId,date);
 if(talk.status!=='accepted'||talk.acceptedUSD===undefined||amount(input.availableCashUSD)<talk.acceptedUSD||!Number.isSafeInteger(input.ownedCount)||input.ownedCount<0||!Number.isSafeInteger(input.maximumOwned)||input.maximumOwned<1||input.ownedCount>=input.maximumOwned||MINOR_WEEKLY_USD_2026[input.level]===undefined)throw new USRuleError('contract');
 const {player,entry}=prepareUSFirstEntry(s.seed,prospect.player,prospect.identity,date,'recorded-action',prospect.eligibility);
 if(entry.eligibility.residency!=='draftRegion')throw new USRuleError('contract');
 player.teamId=clubId;player.status='active';player.origin.overallPick=slot.overall;player.origin.draftYear=s.year;player.origin.draftGrade=player.scouting.futureValue;
 const year=Number(date.slice(0,4)),career:USProfessionalRecord={signedAge:entry.signedAge,professionalSeasons:[],professionalExperienceSeasons:[],majorContractStartYears:[],service:[{year,days:0,basis:'recorded'}],hasMajorExperience:false,continuousClubSince:year};
 const contract:USDContract={clubId,kind:'minor',signedYear:year,signedOn:date,salaries:[{year,majorUSD:MAJOR_MINIMUM_USD_2026,minorWeeklyUSD:MINOR_WEEKLY_USD_2026[input.level]}],signingBonusUSD:talk.acceptedUSD,majorSalaryGuaranteed:false,noTrade:false,waivedExpansionProtection:false};
 const session={...s,clockDate:date,talks:{...s.talks,[playerId]:{...talk,status:'signed' as const,signedOn:date}}};
 return {session,signing:{player,identity:structuredClone(prospect.identity),career,contract,entry,slot:structuredClone(slot),bonusUSD:talk.acceptedUSD,level:input.level}};
}
/** Deadlines may differ for college-exhausted players. Run at the next game-day boundary;
 * a player remains signable throughout the deadline date, including its last UI turn. */
export function expireUSAmateurNegotiations(s:USAmateurDraftSession,date:string):USAmateurDraftSession {
 atDate(s,date);const talks={...s.talks},compensation=[...s.compensation];
 for(const [id,talk] of Object.entries(talks)){
  if(['signed','expired'].includes(talk.status)||date<=s.prospects[id]!.signingDeadline)continue;
  talks[id]={...talk,status:'expired'};const slot=s.slots.find(p=>p.id===talk.slotId)!;
  if(slot.round<=3&&s.prospects[id]!.unsignedCompensationEligible){
   const repeat=slot.kind==='unsignedComp';
   compensation.push({id:`unsigned:${s.year}:${slot.id}`,clubId:slot.clubId,sourceDraftYear:s.year,sourceSlotId:slot.id,sourceOverall:slot.overall,placement:slot.round===3?{kind:'afterRound3',repeat}:{kind:'overall',overall:slot.overall+(repeat?0:1),repeat}});
  }
 }
 return {...s,clockDate:date,talks,compensation};
}
export function closeUSAmateurDraft(s:USAmateurDraftSession,date:string):USAmateurDraftSession {
 if(s.next!==s.slots.length)throw new USRuleError('draftState');
 const next=expireUSAmateurNegotiations(s,date);
 if(Object.values(next.talks).some(t=>!['signed','expired'].includes(t.status)))throw new USRuleError('contract');
 return {...next,closed:true};
}
/** Save-boundary validation; no draws, contracts or awards are regenerated. */
export function checkUSAmateurDraft(s:USAmateurDraftSession):boolean {
 try{
  if(s.version!==1||typeof s.closed!=='boolean'||!validISODate(s.clockDate)||!Number.isSafeInteger(s.next)||s.next<0||s.next>s.slots.length||s.picks.length!==s.next)return false;
  createUSAmateurDraft({seed:s.seed,year:s.year,clubs:s.clubs,slots:s.slots,prospects:Object.values(s.prospects),openedOn:s.slots[0]!.date,ordinaryDeadline:s.ordinaryDeadline,negotiationUnitUSD:s.negotiationUnitUSD});
  const picked=new Set<string>(),expectedCompensation:USUnsignedDraftCompensation[]=[];
  for(const [i,pick] of s.picks.entries()){
   const slot=s.slots[i]!;if(slot.id!==pick.slotId||pick.date!==slot.date||pick.date>s.clockDate)return false;
   if(pick.playerId===null)continue;
   const talk=s.talks[pick.playerId];if(picked.has(pick.playerId)||!s.prospects[pick.playerId]||!talk||talk.slotId!==slot.id||talk.playerId!==pick.playerId||talk.selectedOn!==pick.date)return false;picked.add(pick.playerId);
   const eligibility=s.prospects[pick.playerId]!;if(!mayReselectUSUnsignedProspect(eligibility.priorSelectingClubs??[],slot.clubId,eligibility.reselectionConsentedClubs??[]))return false;
   if(!['selected','counter','accepted','signed','refused','expired'].includes(talk.status)||amount(talk.askUSD)===0||talk.offers.length>2)return false;
   let last=pick.date;
   for(const [i,offer] of talk.offers.entries()){
    if(offer.basis!==undefined&&(offer.basis!=='sourceCPU-slot'||i!==0||talk.offers.length!==1||offer.result!=='signed'||offer.offerUSD!==talk.askUSD))return false;
    if(!validISODate(offer.date)||offer.date<last||offer.date>s.clockDate||offer.date>s.prospects[pick.playerId]!.signingDeadline||!['signed','counter','refused'].includes(offer.result)||i===1&&(talk.offers[0]!.result!=='counter'||offer.result==='counter'))return false;
    amount(offer.offerUSD);if(offer.result==='counter'?(offer.counterUSD===undefined||amount(offer.counterUSD)===0):offer.counterUSD!==undefined)return false;last=offer.date;
   }
   const first=talk.offers[0],final=talk.offers.at(-1),prospect=s.prospects[pick.playerId]!,initialAsk=prospect.askUSD==='assignedSlot'?(slot.round<=10?slot.slotUSD:prospect.lateRoundAskUSD!):prospect.askUSD;
   if(talk.askUSD!==(first?.result==='counter'?first.counterUSD:initialAsk))return false;
   const accepted=final?.result==='signed'?(talk.offers.length===2?talk.askUSD:final.offerUSD):undefined;
   if(talk.acceptedUSD!==accepted||accepted!==undefined&&(amount(accepted)===0||final!.offerUSD<accepted))return false;
   const expectedStatus=final?.result==='signed'?'accepted':final?.result??'selected';
   if(talk.status!=='expired'&&talk.status!=='signed'&&talk.status!==expectedStatus||talk.status==='signed'&&expectedStatus!=='accepted')return false;
   if(talk.status==='signed'&&(!talk.signedOn||!validISODate(talk.signedOn)||talk.signedOn<last||talk.signedOn>s.clockDate||talk.signedOn>s.prospects[pick.playerId]!.signingDeadline))return false;
   if(talk.status!=='signed'&&talk.signedOn!==undefined)return false;
   if(talk.status==='expired'&&s.clockDate<=s.prospects[pick.playerId]!.signingDeadline)return false;
   if(talk.status==='expired'&&slot.round<=3&&prospect.unsignedCompensationEligible){const repeat=slot.kind==='unsignedComp';expectedCompensation.push({id:`unsigned:${s.year}:${slot.id}`,clubId:slot.clubId,sourceDraftYear:s.year,sourceSlotId:slot.id,sourceOverall:slot.overall,placement:slot.round===3?{kind:'afterRound3',repeat}:{kind:'overall',overall:slot.overall+(repeat?0:1),repeat}})}
  }
  if(Object.keys(s.talks).some(id=>!picked.has(id)))return false;
  if(new Set(s.compensation.map(c=>c.id)).size!==s.compensation.length||s.compensation.length!==expectedCompensation.length||s.compensation.some(c=>{const expected=expectedCompensation.find(x=>x.id===c.id);return !expected||c.clubId!==expected.clubId||c.sourceDraftYear!==expected.sourceDraftYear||c.sourceSlotId!==expected.sourceSlotId||c.sourceOverall!==expected.sourceOverall||c.placement.kind!==expected.placement.kind||c.placement.repeat!==expected.placement.repeat||c.placement.kind==='overall'&&expected.placement.kind==='overall'&&c.placement.overall!==expected.placement.overall}))return false;
  if(s.closed&&(s.next!==s.slots.length||Object.values(s.talks).some(t=>!['signed','expired'].includes(t.status))))return false;
  s.clubs.forEach(club=>usAmateurDraftPool(s,club));return true;
 }catch{return false}
}
