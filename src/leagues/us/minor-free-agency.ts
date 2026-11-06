/** C2 competition for returning US/Canada Minor UPCs. T0 calendar compensation is
 * the price basis; the source game's interest, loyalty and bidding ratios are reused.
 * Minor CBA III(B)(2) limits are scoped to these returning contracts, never Major UPCs. */
import {rng} from '../../draftroom';
import {ageIn,currentValue,isPitcher,keepValue} from '../../league/players';
import {traitsOf} from '../../league/traits';
import {FA,MARKET} from '../../league/tuning';
import {validISODate} from './calendar';
import {initialVeteranYears} from './initial-contracts';
import {MINOR_WEEKLY_USD_2026} from './minor-contracts';
import {salaryT0MinorPlayer,type T0MinorPayrollCalendar} from './minor-payroll-calendar';
import {returningUSMinorTerm,signUSAnnualFreeAgents,validateUSAnnualContractBook,type USAnnualContractBook,type USAnnualFreeAgentSigning} from './annual-contracts';
import {validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import type {USFAFormerClub} from './free-agency';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {remainingUSPayrollReservation,consumeUSPayrollReservation,validateUSPayrollReservations,type USPayrollReservations} from './payroll-reservations';
import {USOfferReservations} from './offer-reservations';
import {historicalUSSigningCapacity} from './historical-roster-capacity';
import {validateUSFAMarketClock,usFAMarketDate,usFAMarketTiming,finishUSFAMarketRound,type USFAContinuation} from './fa-market-clock';
import {inviteUSMinorDepthCandidates} from './minor-depth-recruitment';

export interface USMinorFAOffer {
  level:MinorLevel;weeklyUSD:number;seasons:1|2;bonusUSD:number;terminationGuaranteeUSD:number;
}
export interface USMinorFAClubBudget {
  /** Explicit minor salary appropriation; exceeding the M2 envelope needs a larger budget. */
  annualLimitUSD:number;cashUSD:number;committedPayroll:Record<string,number>;
  /** Unpaid contingent obligations reduce bidding capacity without pretending cash was paid. */
  reservedTerminationUSD?:number;
  rosterMinimumReservations?:USPayrollReservations;
}
export interface USMinorFATalk {
  id:string;formerClub:USFAFormerClub;price:USMinorFAOffer;ask:number;floor:number;loyalty:number;patience:number;
  targetLevels:Record<string,MinorLevel>;offers:Record<string,USMinorFAOffer>;
  interest:Record<string,{enter:number;open:number;most:number}>;decideOn?:number;
  signed?:{clubId:string;date:string;round:number;offer:USMinorFAOffer};unsigned?:boolean;
}
export interface USMinorFAMarket {
  version:1;seed:string;year:number;userClubId:string;openingDate:string;round:number;closed:boolean;
  cpuOnly?:boolean;
  organizationLimit?:number;
  deferRosterTransactions?:true;pendingRoster?:string[];notBefore?:string;
  vacancyPolicy?:'V-depth';
  historicalRosterBalance?:true;
  continuation?:USFAContinuation;
  reservedOrganizationSlots?:Record<string,number>;
  order:string[];talks:Record<string,USMinorFATalk>;budgets:Record<string,USMinorFAClubBudget>;
  /** One actual approved payroll template for every covered club/year, including year two. */
  calendars:Record<string,Record<string,T0MinorPayrollCalendar>>;
  decisions:{round:number;date:string;id:string;clubId:string;kind:'offer'|'withdraw'|'signed'|'unsigned';offer?:USMinorFAOffer}[];
}
export interface OpenUSMinorFreeAgencyInput {
  seed:string;year:number;userClubId:string;openingDate:string;
  cpuOnly?:boolean;
  organizationLimit?:number;
  deferRosterTransactions?:true;
  historicalRosterBalance?:true;
  reservedOrganizationSlots?:Record<string,number>;
  formerClubs:Record<string,USFAFormerClub>;freeAgentContractKinds:Record<string,'major'|'minor'>;
  targetLevels:Record<string,Record<string,MinorLevel>>;
  budgets:Record<string,USMinorFAClubBudget>;calendars:USMinorFAMarket['calendars'];
}
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const lerp=([a,b]:readonly[number,number],t:number)=>a+(b-a)*t;
const open=(t:USMinorFATalk)=>!t.signed&&!t.unsigned;
export const usMinorFADate=(m:USMinorFAMarket)=>usFAMarketDate(m);
export function validateUSMinorFAOffer(o:USMinorFAOffer):void {
  if(!o||!MINOR_LEVELS.includes(o.level)||![1,2].includes(o.seasons)||!integer(o.weeklyUSD)||o.weeklyUSD<MINOR_WEEKLY_USD_2026[o.level]||o.weeklyUSD>8400||!integer(o.bonusUSD)||!integer(o.terminationGuaranteeUSD)||o.bonusUSD+o.terminationGuaranteeUSD>100000)throw new USRuleError('contract');
}
export function usMinorFAAnnualCosts(m:USMinorFAMarket,clubId:string,o:USMinorFAOffer):Record<string,number> {
  validateUSMinorFAOffer(o);const costs:Record<string,number>={};
  for(let n=0;n<o.seasons;n++){
    const year=m.year+n,calendar=m.calendars[clubId]?.[String(year)];if(!calendar||calendar.year!==year)throw new USRuleError('calendar');
    // Offers reserve complete future payroll. Actual payments still follow the dated ledger.
    costs[String(year)]=salaryT0MinorPlayer(calendar,`${year}-01-01`,o.level,'minor',o.weeklyUSD).usd;
  }
  return costs;
}
export const usMinorFAOfferValue=(m:USMinorFAMarket,clubId:string,o:USMinorFAOffer)=>Object.values(usMinorFAAnnualCosts(m,clubId,o)).reduce((a,b)=>a+b,0)+o.bonusUSD*FA.value.bonus;
export const usMinorFAUtility=(m:USMinorFAMarket,t:USMinorFATalk,clubId:string,o:USMinorFAOffer)=>usMinorFAOfferValue(m,clubId,o)*(1+(clubId===t.formerClub.clubId?t.loyalty:0));
export function usMinorFAOfferFits(m:USMinorFAMarket,id:string,clubId:string,o:USMinorFAOffer,index?:{reservations:USOfferReservations;costs:(club:string,offer:USMinorFAOffer)=>Record<string,number>}):boolean {
  const costs=index?index.costs(clubId,o):usMinorFAAnnualCosts(m,clubId,o),budget=m.budgets[clubId];if(!budget)return false;
  if(index){const other=index.reservations.excluding(clubId,id);return o.bonusUSD+o.terminationGuaranteeUSD+other.cashUSD<=budget.cashUSD-(budget.reservedTerminationUSD??0)&&Object.entries(costs).every(([y,n])=>(budget.committedPayroll[y]??0)+(other.annualUSD[y]??0)+n+remainingUSPayrollReservation(budget.rosterMinimumReservations,Number(y),(other.counts[y]??0)+1)<=budget.annualLimitUSD);}
  let cash=o.bonusUSD+o.terminationGuaranteeUSD;const reserved:Record<string,number>={},replacementCounts:Record<string,number>={};
  for(const t of Object.values(m.talks))if(t.id!==id&&open(t)&&t.offers[clubId]){
    const offer=t.offers[clubId]!;cash+=offer.bonusUSD+offer.terminationGuaranteeUSD;
    for(const [y,n] of Object.entries(usMinorFAAnnualCosts(m,clubId,offer))){reserved[y]=(reserved[y]??0)+n;replacementCounts[y]=(replacementCounts[y]??0)+1;}
  }
  return cash<=budget.cashUSD-(budget.reservedTerminationUSD??0)&&Object.entries(costs).every(([y,n])=>(budget.committedPayroll[y]??0)+(reserved[y]??0)+n+remainingUSPayrollReservation(budget.rosterMinimumReservations,Number(y),(replacementCounts[y]??0)+1)<=budget.annualLimitUSD);
}
function bestOffer(m:USMinorFAMarket,t:USMinorFATalk):{clubId:string;u:number}|null {
  let best:{clubId:string;u:number}|null=null;
  for(const clubId of Object.keys(t.offers).sort()){
    const u=usMinorFAUtility(m,t,clubId,t.offers[clubId]!);
    if(!best||u>best.u+1e-6||Math.abs(u-best.u)<=1e-6&&clubId===t.formerClub.clubId)best={clubId,u};
  }
  return best;
}
function improvement(s:USPersonnel,clubId:string,id:string):number {
  const p=s.players[id]!,same=s.rights[clubId]!.map(i=>s.players[i]!).filter(q=>q.id!==id&&(isPitcher(p)?q.role===p.role:q.position===p.position)).map(currentValue).sort((a,b)=>b-a);
  return currentValue(p)-(same[isPitcher(p)?p.role==='SP'?3:5:0]??40);
}
export function validateUSMinorFAMarket(m:USMinorFAMarket):void {
  validateUSFAMarketClock(m);
  if(m.vacancyPolicy!==undefined&&(m.vacancyPolicy!=='V-depth'||!m.deferRosterTransactions||m.organizationLimit!==175||m.cpuOnly))throw new USRuleError('contract');
  if(m.continuation?.reopened.some(id=>!m.talks[id]))throw new USRuleError('contract');
  if(m?.notBefore!==undefined&&(!validISODate(m.notBefore)||m.notBefore<m.openingDate))throw new USRuleError('calendar');
  if(m?.deferRosterTransactions!==undefined&&(m.deferRosterTransactions!==true||m.historicalRosterBalance||m.organizationLimit!==175))throw new USRuleError('contract');
  if(m?.historicalRosterBalance!==undefined&&(m.historicalRosterBalance!==true||!m.cpuOnly||m.organizationLimit!==175))throw new USRuleError('contract');
  if(!m||m.version!==1||!m.seed||!Number.isSafeInteger(m.year)||!validISODate(m.openingDate)||Number(m.openingDate.slice(0,4))<m.year-1||Number(m.openingDate.slice(0,4))>m.year||!integer(m.round)||!m.budgets[m.userClubId]||!Array.isArray(m.order)||new Set(m.order).size!==m.order.length||Object.keys(m.talks).length!==m.order.length||!Array.isArray(m.decisions))throw new USRuleError('contract');
  if(m.cpuOnly!==undefined&&typeof m.cpuOnly!=='boolean'||m.organizationLimit!==undefined&&(!integer(m.organizationLimit)||m.organizationLimit<1))throw new USRuleError('contract');
  if(m.pendingRoster!==undefined&&(!m.deferRosterTransactions||m.closed||!Array.isArray(m.pendingRoster)||!m.pendingRoster.length||new Set(m.pendingRoster).size!==m.pendingRoster.length||m.pendingRoster.some(id=>!m.talks[id]||!open(m.talks[id]!))))throw new USRuleError('contract');
  for(const [club,n] of Object.entries(m.reservedOrganizationSlots??{}))if(!m.budgets[club]||!integer(n)||n>40)throw new USRuleError('contract');
  for(const [club,b] of Object.entries(m.budgets)){
    if(!integer(b.annualLimitUSD)||!integer(b.cashUSD)||!integer(b.reservedTerminationUSD??0)||(b.reservedTerminationUSD??0)>b.cashUSD||Object.entries(b.committedPayroll).some(([y,n])=>!/^\d{4}$/.test(y)||!Number.isFinite(n)||n<0))throw new USRuleError('contract');
    if(b.rosterMinimumReservations)validateUSPayrollReservations(b.rosterMinimumReservations);
    for(const year of [m.year,m.year+1])if(m.calendars[club]?.[String(year)]?.year!==year)throw new USRuleError('calendar');
  }
  for(const id of m.order){
    const t=m.talks[id];if(!t||t.id!==id||!m.budgets[t.formerClub.clubId]||!Number.isSafeInteger(t.formerClub.continuousClubSince)||![t.ask,t.floor,t.loyalty,t.patience].every(Number.isFinite)||t.ask<=0||t.floor<=0||t.loyalty<0||!integer(t.patience)||t.decideOn!==undefined&&!integer(t.decideOn)||t.signed&&t.unsigned)throw new USRuleError('contract');
    validateUSMinorFAOffer(t.price);
    for(const club of Object.keys(m.budgets))if(!MINOR_LEVELS.includes(t.targetLevels[club]!))throw new USRuleError('contract');
    for(const [club,o] of Object.entries(t.offers)){if(!m.budgets[club])throw new USRuleError('clubs');usMinorFAAnnualCosts(m,club,o);}
    for(const [club,i] of Object.entries(t.interest))if(!m.budgets[club]||club===m.userClubId&&!m.cpuOnly||!integer(i.enter)||![i.open,i.most].every(v=>Number.isFinite(v)&&v>0))throw new USRuleError('contract');
    if(t.signed){if(!m.budgets[t.signed.clubId]||!validISODate(t.signed.date)||!integer(t.signed.round)||t.signed.round>m.round||!m.continuation&&t.signed.round>=FA.rounds.length)throw new USRuleError('contract');validateUSMinorFAOffer(t.signed.offer);}
  }
  for(const d of m.decisions){
    if(!m.talks[d.id]||!integer(d.round)||d.round>m.round||!m.continuation&&d.round>=FA.rounds.length||!validISODate(d.date)||!['offer','withdraw','signed','unsigned'].includes(d.kind)||d.kind!=='unsigned'&&!m.budgets[d.clubId])throw new USRuleError('contract');
    if(d.offer)validateUSMinorFAOffer(d.offer);
  }
}
export function openUSMinorFreeAgency(s:USPersonnel,book:USAnnualContractBook,input:OpenUSMinorFreeAgencyInput):USMinorFAMarket {
  validatePersonnel(s);validateUSAnnualContractBook(book);
  const m:USMinorFAMarket={version:1,seed:input.seed,year:input.year,userClubId:input.userClubId,openingDate:input.openingDate,round:0,closed:false,order:[],talks:{},budgets:structuredClone(input.budgets),calendars:structuredClone(input.calendars),decisions:[],...(input.cpuOnly?{cpuOnly:true}:{}),...(input.organizationLimit===undefined?{}:{organizationLimit:input.organizationLimit})};
  if(input.reservedOrganizationSlots)m.reservedOrganizationSlots=structuredClone(input.reservedOrganizationSlots);
  if(input.historicalRosterBalance)m.historicalRosterBalance=true;
  if(input.deferRosterTransactions)m.deferRosterTransactions=true;
  if(Object.keys(m.budgets).some(id=>!s.rights[id]))throw new USRuleError('clubs');
  const ids=Object.keys(input.formerClubs).sort((a,b)=>currentValue(s.players[b]!)-currentValue(s.players[a]!)||a.localeCompare(b,'en'));
  for(const id of ids){
    const p=s.players[id],former=input.formerClubs[id]!,targets=input.targetLevels[id];
    if(input.freeAgentContractKinds[id]!=='minor'||!p||p.status!=='freeAgent'||p.teamId!==null||!s.careers[id]||!targets||!MINOR_LEVELS.includes(targets[former.clubId]!))throw new USRuleError('contract');
    const r=rng(`${input.seed}|us-minor-fa-talk|${input.year}|${id}`),level=targets[former.clubId]!,price:USMinorFAOffer={level,weeklyUSD:MINOR_WEEKLY_USD_2026[level],seasons:Math.min(2,initialVeteranYears(ageIn(p,m.year))) as 1|2,bonusUSD:0,terminationGuaranteeUSD:0};
    const ask=usMinorFAOfferValue(m,former.clubId,price)*lerp(FA.greed,r());
    const t:USMinorFATalk={id,formerClub:structuredClone(former),targetLevels:structuredClone(targets),price,ask,floor:ask*FA.floorStart,loyalty:lerp(FA.loyalty,(r()+traitsOf(p).loyalty/100)/2),patience:Math.round(lerp(FA.patience,r())),offers:{},interest:{}};
    for(const club of Object.keys(m.budgets).sort())if(club!==m.userClubId||m.cpuOnly){
      const own=club===former.clubId,gain=improvement(s,club,id),b=m.budgets[club]!;
      let chance=own?(keepValue(p,m.year)>=FA.ai.keepOwn.value?FA.ai.keepOwn.chance:MARKET.stay*(ageIn(p,m.year)<=32?1:0.8)*0.6):MARKET.interest.base+gain*MARKET.interest.perGain;
      if(!own&&b.annualLimitUSD-(b.committedPayroll[String(m.year)]??0)<usMinorFAAnnualCosts(m,club,{...price,level:targets[club]!,weeklyUSD:MINOR_WEEKLY_USD_2026[targets[club]!]})[String(m.year)]!)chance*=MARKET.interest.overCap;
      if(!own&&ageIn(p,m.year)>=34)chance*=0.6;
      if(r()>=Math.max(0,Math.min(own?1:MARKET.interest.max,chance)))continue;
      const need=Math.max(0.8,Math.min(1.25,0.9+gain*0.02));
      t.interest[club]={enter:own?Math.floor(r()*2):Math.floor(r()**2*7),open:lerp(FA.ai.open,r())*need,most:lerp(FA.ai.most,r())*need};
    }
    m.order.push(id);m.talks[id]=t;
  }
  validateUSMinorFAMarket(m);return m;
}
export function submitUSMinorFAOffer(market:USMinorFAMarket,id:string,clubId:string,offer:USMinorFAOffer):USMinorFAMarket {
  validateUSMinorFAMarket(market);validateUSMinorFAOffer(offer);
  if(market.cpuOnly||market.closed||clubId!==market.userClubId||!market.talks[id]||!open(market.talks[id]!)||!usMinorFAOfferFits(market,id,clubId,offer))throw new USRuleError('contract');
  const m=structuredClone(market);m.talks[id]!.offers[clubId]=structuredClone(offer);m.decisions.push({round:m.round,date:usMinorFADate(m),id,clubId,kind:'offer',offer:structuredClone(offer)});return m;
}
export function withdrawUSMinorFAOffer(market:USMinorFAMarket,id:string,clubId:string):USMinorFAMarket {
  validateUSMinorFAMarket(market);if(market.cpuOnly||market.closed||clubId!==market.userClubId||!market.talks[id]||!open(market.talks[id]!))throw new USRuleError('contract');
  const m=structuredClone(market);delete m.talks[id]!.offers[clubId];m.decisions.push({round:m.round,date:usMinorFADate(m),id,clubId,kind:'withdraw'});return m;
}
export function usMinorFAResponse(m:USMinorFAMarket,id:string,clubId=m.userClubId):{state:'unsigned'|'signed'|'noOffer'|'great'|'ok'|'short'|'far';ratio?:number;behind?:number} {
  const t=m.talks[id];if(!t)throw new USRuleError('contract');if(t.signed)return {state:'signed'};if(t.unsigned)return {state:'unsigned'};
  const o=t.offers[clubId];if(!o)return {state:'noOffer'};
  const u=usMinorFAUtility(m,t,clubId,o),ratio=u/t.floor,best=bestOffer(m,t);
  return {state:ratio>=FA.overwhelm?'great':ratio>=1?'ok':ratio>=0.9?'short':'far',ratio,...(best&&best.clubId!==clubId&&best.u>u?{behind:best.u/u-1}:{})};
}
export function advanceUSMinorFARound(s:USPersonnel,book:USAnnualContractBook,market:USMinorFAMarket):{personnel:USPersonnel;book:USAnnualContractBook;market:USMinorFAMarket;blocked:{id:string;clubId:string;reason:string}[]} {
  validatePersonnel(s);validateUSAnnualContractBook(book);validateUSMinorFAMarket(market);if(market.closed)throw new USRuleError('contract');
  const m=structuredClone(market),signings:USAnnualFreeAgentSigning[]=[],reservedSlots:Record<string,number>={},r=rng(`${m.seed}|us-minor-fa-round|${m.year}|${m.round}`),{day,previous,last}=usFAMarketTiming(m);
  const costCache=new Map<string,Record<string,number>>(),reservations=new USOfferReservations();
  const capacity=m.historicalRosterBalance?historicalUSSigningCapacity(s):null;
  const pending=new Set(m.pendingRoster??[]),blocked:{id:string;clubId:string;reason:string}[]=[];
  const costs=(club:string,o:USMinorFAOffer)=>{const key=`${club}|${o.level}|${o.seasons}|${o.weeklyUSD}`;let value=costCache.get(key);if(!value){value=usMinorFAAnnualCosts(m,club,o);costCache.set(key,value)}return value};
  const reserve=(t:USMinorFATalk,club:string,o:USMinorFAOffer|null)=>reservations.set(club,t.id,o?{cashUSD:o.bonusUSD+o.terminationGuaranteeUSD,annualUSD:costs(club,o)}:null);
  for(const t of Object.values(m.talks))if(open(t))for(const [club,o] of Object.entries(t.offers))reserve(t,club,o);
  const fits=(id:string,club:string,o:USMinorFAOffer)=>usMinorFAOfferFits(m,id,club,o,{reservations,costs});
  const setOffer=(t:USMinorFATalk,club:string,o:USMinorFAOffer|null)=>{reserve(t,club,o);if(o)t.offers[club]=o;else delete t.offers[club]};
  const settled=(t:USMinorFATalk)=>{for(const club of Object.keys(t.offers))reserve(t,club,null)};
  const scaled=(t:USMinorFATalk,club:string,k:number):USMinorFAOffer=>({...t.price,level:t.targetLevels[club]!,weeklyUSD:Math.min(8400,Math.max(MINOR_WEEKLY_USD_2026[t.targetLevels[club]!],Math.round(MINOR_WEEKLY_USD_2026[t.targetLevels[club]!]*k)))});
  inviteUSMinorDepthCandidates(s,m,scaled,fits,(t,c,o)=>setOffer(t,c,o));
  for(const id of m.order){
    const t=m.talks[id]!;if(!open(t)||pending.size)continue;if(s.players[id]?.status!=='freeAgent'||s.players[id]?.teamId!==null)throw new USRuleError('contract');
    const lead=t.decideOn!==undefined?bestOffer(m,t):null;
    for(const club of Object.keys(t.interest).sort()){
      const interest=t.interest[club]!,bid=t.offers[club];
      if(capacity&&!capacity.fits(club,id)||!m.deferRosterTransactions&&m.organizationLimit!==undefined&&s.rights[club]!.length+(m.reservedOrganizationSlots?.[club]??0)>=m.organizationLimit||bid&&!fits(id,club,bid)){setOffer(t,club,null);continue;}
      if(!bid){
        if(m.round<interest.enter)continue;
        if(club!==t.formerClub.clubId&&improvement(s,club,id)<-3&&r()<0.6){delete t.interest[club];continue;}
        const offer=scaled(t,club,interest.open);if(fits(id,club,offer))setOffer(t,club,offer);
      }else{
        const now=bid.weeklyUSD/MINOR_WEEKLY_USD_2026[t.targetLevels[club]!],k=lead&&lead.clubId!==club&&r()<FA.ai.raise?now*(lead.u/usMinorFAUtility(m,t,club,bid))*(1.01+r()*0.04):!lead&&r()<FA.ai.nudge?now*(1+lerp(FA.ai.step,r())):0;
        if(k&&(k<=interest.most||now<interest.most)){const offer=scaled(t,club,Math.min(k,interest.most));if(fits(id,club,offer))setOffer(t,club,offer);}
      }
    }
  }
  for(const id of m.order){
    const t=m.talks[id]!;if(!open(t)||pending.size&&!pending.has(id))continue;let best=bestOffer(m,t);
    while(best&&(capacity&&!capacity.fits(best.clubId,id)||!m.deferRosterTransactions&&m.organizationLimit!==undefined&&s.rights[best.clubId]!.length+(reservedSlots[best.clubId]??0)+(m.reservedOrganizationSlots?.[best.clubId]??0)>=m.organizationLimit||!fits(id,best.clubId,t.offers[best.clubId]!))){setOffer(t,best.clubId,null);best=bestOffer(m,t);}
    let sign=!!best&&(last||best.u>=t.floor*FA.overwhelm);
    if(best&&!sign&&best.u>=t.floor){if(t.decideOn===undefined)t.decideOn=day+t.patience;else if(day>=t.decideOn)sign=true;}
    if(best&&sign){
      if(m.organizationLimit!==undefined&&s.rights[best.clubId]!.length+(reservedSlots[best.clubId]??0)+(m.reservedOrganizationSlots?.[best.clubId]??0)>=m.organizationLimit){blocked.push({id,clubId:best.clubId,reason:'organization175'});continue;}
      const offer=t.offers[best.clubId]!,contract:USDContract={clubId:best.clubId,kind:'minor',signedYear:m.year,signedOn:usMinorFADate(m),majorSalaryGuaranteed:false,signingBonusUSD:offer.bonusUSD,minorTerminationGuaranteeUSD:offer.terminationGuaranteeUSD,noTrade:false,waivedExpansionProtection:false,salaries:Array.from({length:offer.seasons},(_,n)=>({year:m.year+n,majorUSD:780000,minorWeeklyUSD:offer.weeklyUSD}))};
      signings.push({id,contract,minorTerm:returningUSMinorTerm(usMinorFADate(m),offer.seasons,m.year),...(best.clubId===t.formerClub.clubId?{continuousClubSince:t.formerClub.continuousClubSince}:{})});
      reservedSlots[best.clubId]=(reservedSlots[best.clubId]??0)+1;
      capacity?.accept(best.clubId,id);
      t.signed={clubId:best.clubId,date:usMinorFADate(m),round:m.round,offer:structuredClone(offer)};
      settled(t);
      const budget=m.budgets[best.clubId]!;budget.cashUSD-=offer.bonusUSD;
      for(const [y,n] of Object.entries(usMinorFAAnnualCosts(m,best.clubId,offer))){budget.committedPayroll[y]=(budget.committedPayroll[y]??0)+n;consumeUSPayrollReservation(budget.rosterMinimumReservations,Number(y));}
      // Termination guarantee is an unpaid obligation, retained in the contract and cash reserve.
      if(offer.terminationGuaranteeUSD)budget.reservedTerminationUSD=(budget.reservedTerminationUSD??0)+offer.terminationGuaranteeUSD;
      m.decisions.push({round:m.round,date:usMinorFADate(m),id,clubId:best.clubId,kind:'signed',offer:structuredClone(offer)});
    }else if(last){t.unsigned=true;settled(t);m.decisions.push({round:m.round,date:usMinorFADate(m),id,clubId:'',kind:'unsigned'});}
    else if(!best||best.u<t.floor){
      delete t.decideOn;if(Object.keys(t.offers).length<3)t.floor*=1-((ageIn(s.players[id]!,m.year)>=33?FA.coolOld:FA.coolPerWeek)*(day-previous))/7;
      if(best)t.floor-=(t.floor-best.u)*FA.meet;t.floor=Math.max(t.ask*FA.floorMin,t.floor);
    }
  }
  delete m.pendingRoster;
  // A player released while the last round waits for another roster decision
  // enters the saved pool after its bidding pass. There is no next scheduled
  // pass: retain him as unsigned instead of closing with an unresolved talk.
  if(last&&!blocked.length)for(const id of m.order){const t=m.talks[id]!;if(open(t)){t.unsigned=true;settled(t);m.decisions.push({round:m.round,date:usMinorFADate(m),id,clubId:'',kind:'unsigned'});}}
  if(blocked.length)m.pendingRoster=blocked.map(p=>p.id);else finishUSFAMarketRound(m);
  validateUSMinorFAMarket(m);
  const result=signings.length?signUSAnnualFreeAgents(s,book,signings):{personnel:s,book};return {...result,market:m,blocked};
}
