/** DG1 supply, before any selection, contract, professional activity or bonus demand.
 * Original abilities and ages are unchanged. Every generated prospect is retained. */
import type {Player} from '../../model/types';
import type {Intent} from '../../draftroom';
import {developmentClass} from './player-supply';
import {createUSIdentity,applyUSIdentity,type USIdentity} from './identity';
import {createUSEntryEligibility,entryQualificationsMet,type USEntryEligibility} from './entry-eligibility';
import {usInternationalWindow,type USInternationalRegistration} from './amateur-rules';
import {USRuleError} from './types';

export interface USUnsignedProspect {
 player:Player;identity:USIdentity;eligibility:USEntryEligibility;
 /** Original public intention, kept outside the anonymized Korean biography. */
 negotiationIntent:Intent;sourcePathway:string;
 medical:{status:'normal';basis:'fictional-DG1'};
 registration?:USInternationalRegistration;
}
export interface USProspectSupply {
 version:1;policy:'DG1';seed:string;year:number;clubCount:number;draftSelectionCount:number;batches:number;
 prospects:Record<string,USUnsignedProspect>;domestic:string[];international:string[];unavailable:string[];
 /** Independent dates must not regenerate an already open recruitment pool.
  * Eligible entrants from the other pathway are retained as generation evidence. */
 scope?:'domestic'|'international';held?:string[];
}
export function generateUSProspectSupply(seed:string,year:number,clubCount:number,draftSelectionCount:number,scope?:'domestic'|'international'):USProspectSupply {
 if(!seed||!Number.isSafeInteger(year)||year<1900||year>9998||![30,32].includes(clubCount)||!Number.isSafeInteger(draftSelectionCount)||draftSelectionCount<(scope==='international'?0:1)||scope==='international'&&draftSelectionCount!==0)throw new USRuleError('draftState');
 const supply:USProspectSupply={version:1,policy:'DG1',seed,year,clubCount,draftSelectionCount,batches:0,prospects:{},domestic:[],international:[],unavailable:[],...(scope?{scope,held:[]}:{})};
 const domesticTarget=scope==='international'?0:Math.ceil(draftSelectionCount*1.5),internationalTarget=scope==='domestic'?0:clubCount*20;
 while(supply.domestic.length<domesticTarget||supply.international.length<internationalTarget){
  if(supply.batches>=1000)throw new USRuleError('draftState');
  const batch=supply.batches++;
  for(const raw of developmentClass(`${seed}|live-amateurs${scope?'|'+scope:''}`,year,batch)){
   const player=structuredClone(raw);player.id=`us-amateur:${year}:${scope?scope+':':''}${raw.id}`;player.status='amateur';player.teamId=null;player.contract=null;
   const identity=createUSIdentity(seed,player.id),preliminary=createUSEntryEligibility(seed,player,identity,`${year}-01-15`),domestic=preliminary.residency==='draftRegion';
   const eligibility=domestic?createUSEntryEligibility(seed,player,identity,`${year}-07-11`):preliminary;
   const row:USUnsignedProspect={player,identity,eligibility,negotiationIntent:player.amateur.intent??null,sourcePathway:player.origin.entryCategory??'',medical:{status:'normal',basis:'fictional-DG1'},...(!domestic?{registration:{periodYear:year,registeredOn:`${year-1}-11-01`}}:{})};
   applyUSIdentity(player,identity);supply.prospects[player.id]=row;
   if(!entryQualificationsMet(eligibility,player.birthday))supply.unavailable.push(player.id);
   else if(domestic&&scope==='international'||!domestic&&scope==='domestic')supply.held!.push(player.id);
   else if(domestic)supply.domestic.push(player.id);else supply.international.push(player.id);
  }
 }
 return supply;
}
export function checkUSProspectSupply(s:USProspectSupply):boolean {
 try{
  if(!s||s.version!==1||s.policy!=='DG1'||!s.seed||!Number.isSafeInteger(s.year)||![30,32].includes(s.clubCount)||!Number.isSafeInteger(s.draftSelectionCount)||s.draftSelectionCount<(s.scope==='international'?0:1)||!Number.isSafeInteger(s.batches)||s.batches<1||s.batches>1000||s.scope!==undefined&&!['domestic','international'].includes(s.scope))return false;
  const ids=[...s.domestic,...s.international,...s.unavailable,...(s.held??[])];
  if(new Set(ids).size!==ids.length||ids.length!==Object.keys(s.prospects).length||s.domestic.length<Math.ceil(s.draftSelectionCount*1.5)||s.scope!=='domestic'&&s.international.length<s.clubCount*20||s.scope==='domestic'&&s.international.length||s.scope==='international'&&(s.domestic.length||s.draftSelectionCount)||!s.scope&&s.held?.length)return false;
  for(const id of ids){
   const p=s.prospects[id];if(!p||p.player.id!==id||p.player.status!=='amateur'||p.player.teamId||p.player.contract||p.player.career.length||p.medical.status!=='normal'||p.medical.basis!=='fictional-DG1'||![null,'college','abroad'].includes(p.negotiationIntent))return false;
   if(s.domestic.includes(id)&&(!entryQualificationsMet(p.eligibility,p.player.birthday)||p.eligibility.residency!=='draftRegion'||p.registration))return false;
   if(s.international.includes(id)&&(!entryQualificationsMet(p.eligibility,p.player.birthday)||p.eligibility.residency!=='internationalRegion'||!p.registration||!usInternationalWindow(`${s.year}-01-15`,p.registration)))return false;
   if(s.unavailable.includes(id)&&entryQualificationsMet(p.eligibility,p.player.birthday))return false;
   if(s.held?.includes(id)&&(!entryQualificationsMet(p.eligibility,p.player.birthday)||p.eligibility.residency!==(s.scope==='international'?'draftRegion':'internationalRegion')))return false;
  }
  return true;
 }catch{return false;}
}
