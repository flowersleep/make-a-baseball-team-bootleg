/** C2: source public scouting, loyalty, appetite and bidding ratios, with explicit USD
 * club budgets. No Korean compensation players, foreign-player cap or inferred QO status. */
import {rng} from '../../draftroom';
import {ageIn,currentValue,isPitcher,keepValue} from '../../league/players';
import {FA,MARKET} from '../../league/tuning';
import {validISODate} from './calendar';
import {MAJOR_MINIMUM_USD_2026} from './contracts';
import {marketSalary} from './economy';
import {quoteUSFAPlayer} from './fa-valuation';
import {fortyManMinorMinimum} from './minor-contracts';
import {signUSAnnualFreeAgents,validateUSAnnualContractBook,type USAnnualContractBook,type USAnnualFreeAgentSigning} from './annual-contracts';
import {validatePersonnel,type USPersonnel,type USDContract} from './personnel';
import {serviceTotal} from './service-history';
import {USRuleError} from './types';
import {remainingUSPayrollReservation,consumeUSPayrollReservation,validateUSPayrollReservations,type USPayrollReservations} from './payroll-reservations';
import {historicalUSSigningCapacity} from './historical-roster-capacity';
import {validateUSFAMarketClock,usFAMarketDate,usFAMarketTiming,finishUSFAMarketRound,type USFAContinuation} from './fa-market-clock';

export interface USFAOffer {years:number;annualUSD:number;bonusUSD:number;noTrade:boolean}
/** A live-season acceptance needs an actual legal assignment. This callback is
 * transaction-local; the saved flag continues to block a call without it. */
export type USFASigningGate=(signing:USAnnualFreeAgentSigning)=>boolean;
export interface USFAClubBudget {payrollLimitUSD:number;cashUSD:number;committedPayroll:Record<string,number>;rosterMinimumReservations?:USPayrollReservations}
export interface USFAFormerClub {clubId:string;continuousClubSince:number}
/** This is an external transaction receipt, not a fabricated draft-pick compensation rule. */
export type USFACompensation={status:'clear'}|{status:'pending';reason:string}|{status:'resolved';receiptId:string};
export interface USFATalk {
  /** A real subsequent release ends any earlier QO-linked contract episode. */
  postContractRelease?:string;
  id:string;formerClub:USFAFormerClub;price:USFAOffer;ask:number;floor:number;loyalty:number;patience:number;
  offers:Record<string,USFAOffer>;interest:Record<string,{enter:number;open:number;most:number}>;
  compensation:Record<string,USFACompensation>;
  decideOn?:number;
  signed?:{clubId:string;date:string;round:number;offer:USFAOffer};
  unsigned?:boolean;
}
export interface USFAMarket {
  version:1;seed:string;year:number;userClubId:string;openingDate:string;round:number;closed:boolean;
  /** Historical competition has no user-controlled club; every club uses the same source AI. */
  cpuOnly?:boolean;
  organizationLimit?:number;
  deferRosterTransactions?:true;
  historicalRosterBalance?:true;
  assignmentRequired?:true;
  /** Outstanding tender guarantees reserve payroll and one return place until
   * accepted, declined or superseded by this player's signed contract. */
  qualifyingOfferReservations?:Record<string,{clubId:string;annualUSD:number}>;
  order:string[];talks:Record<string,USFATalk>;budgets:Record<string,USFAClubBudget>;
  decisions:{round:number;date:string;id:string;clubId:string;kind:'offer'|'withdraw'|'signed'|'unsigned'|'compensationResolved';offer?:USFAOffer;receiptId?:string}[];
  /** A transaction gate resumes only these decisions; it must not run CPU bids twice. */
  pendingCompensation?:string[];
  /** Accepted offers wait for a real roster transaction; no bid is erased to hide a full 40. */
  pendingRoster?:string[];
  /** Actual administrative completion may follow the planned negotiation day. */
  notBefore?:string;
  continuation?:USFAContinuation;
}
export interface OpenUSFreeAgencyInput {
  seed:string;year:number;userClubId:string;openingDate:string;
  cpuOnly?:boolean;
  organizationLimit?:number;
  deferRosterTransactions?:true;
  historicalRosterBalance?:true;
  qualifyingOfferReservations?:USFAMarket['qualifyingOfferReservations'];
  /** Every listed player must already be a genuine free agent, released by annual decisions. */
  formerClubs:Record<string,USFAFormerClub>;
  /** Release source from the annual plan; minor free agents use their separate CBA market. */
  freeAgentContractKinds:Record<string,'major'|'minor'>;
  budgets:Record<string,USFAClubBudget>;
  /** Explicit per-player, per-club compensation clearance; never guess from a city's market size. */
  compensation:Record<string,Record<string,USFACompensation>>;
}
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const lerp=([a,b]:readonly[number,number],t:number)=>a+(b-a)*t;
export const usFAOfferValue=(offer:USFAOffer)=>offer.annualUSD*offer.years+offer.bonusUSD*FA.value.bonus;
export function validateUSFAOffer(o:USFAOffer):void {
  if(!o||!Number.isSafeInteger(o.years)||o.years<1||!integer(o.annualUSD)||o.annualUSD<MAJOR_MINIMUM_USD_2026||!integer(o.bonusUSD)||typeof o.noTrade!=='boolean'||!Number.isSafeInteger(o.annualUSD*o.years+o.bonusUSD))throw new USRuleError('contract');
}
export const usFAUtility=(talk:USFATalk,clubId:string,offer:USFAOffer)=>usFAOfferValue(offer)*(1+(talk.formerClub.clubId===clubId?talk.loyalty:0));
const isOpen=(t:USFATalk)=>!t.signed&&!t.unsigned;
export const usFADate=(market:USFAMarket)=>usFAMarketDate(market);
export function usFAQORosterReservations(m:USFAMarket,club:string,exceptId?:string):number {
  return Object.entries(m.qualifyingOfferReservations??{}).filter(([id,r])=>id!==exceptId&&r.clubId===club).length;
}
function improvement(personnel:USPersonnel,clubId:string,id:string):number {
  return usFARosterImprovement(personnel,clubId,personnel.players[id]!);
}
export function usFARosterImprovement(personnel:USPersonnel,clubId:string,p:import('../../model/types').Player):number {
  const mates=(personnel.reserve40[clubId]??[]).map(i=>personnel.players[i]!).filter(q=>q.id!==p.id);
  const same=mates.filter(q=>isPitcher(p)?q.role===p.role:q.position===p.position).map(currentValue).sort((a,b)=>b-a);
  return currentValue(p)-(same[isPitcher(p)?p.role==='SP'?3:5:0]??40);
}
function leader(t:USFATalk):{clubId:string;u:number}|null {
  let best:{clubId:string;u:number}|null=null;
  for(const clubId of Object.keys(t.offers).sort()){
    const u=usFAUtility(t,clubId,t.offers[clubId]!);
    if(!best||u>best.u+1e-6||Math.abs(u-best.u)<=1e-6&&clubId===t.formerClub.clubId)best={clubId,u};
  }
  return best;
}
/** Commitments on all open offers reserve real payroll/cash; accepting one cannot overspend
 * by forgetting other outstanding offers or the out-years of existing contracts. */
export function usFAOfferFits(market:USFAMarket,id:string,clubId:string,offer:USFAOffer):boolean {
  validateUSFAOffer(offer);const budget=market.budgets[clubId];if(!budget)return false;
  let bonuses=offer.bonusUSD;const reserved:Record<number,number>={},replacementCounts:Record<number,number>={};
  for(const t of Object.values(market.talks))if(t.id!==id&&isOpen(t)){
    const bid=t.offers[clubId];if(!bid)continue;bonuses+=bid.bonusUSD;
    for(let n=0;n<bid.years;n++){reserved[market.year+n]=(reserved[market.year+n]??0)+bid.annualUSD;replacementCounts[market.year+n]=(replacementCounts[market.year+n]??0)+1;}
  }
  if(bonuses>budget.cashUSD)return false;
  // An own-club counteroffer and a pending QO are alternative contracts for one
  // player. Reserve their maximum, never spend the QO twice or forget its floor.
  let qoExtra=0,qoPlaces=0;
  for(const [pid,q] of Object.entries(market.qualifyingOfferReservations??{}))if(q.clubId===clubId){
    const bid=pid===id?offer:market.talks[pid]?.offers[clubId];
    qoExtra+=Math.max(0,q.annualUSD-(bid?.annualUSD??0));if(!bid)qoPlaces++;
  }
  for(let n=0;n<offer.years;n++)if((budget.committedPayroll[String(market.year+n)]??0)+(reserved[market.year+n]??0)+offer.annualUSD+(n===0?qoExtra:0)+remainingUSPayrollReservation(budget.rosterMinimumReservations,market.year+n,(replacementCounts[market.year+n]??0)+1+(n===0?qoPlaces:0))>budget.payrollLimitUSD)return false;
  return true;
}
export function validateUSFAMarket(m:USFAMarket):void {
  if(m?.assignmentRequired!==undefined&&m.assignmentRequired!==true)throw new USRuleError('contract');
  validateUSFAMarketClock(m);
  if(m.continuation?.reopened.some(id=>!m.talks[id]))throw new USRuleError('contract');
  if(m?.notBefore!==undefined&&(!validISODate(m.notBefore)||m.notBefore<m.openingDate))throw new USRuleError('calendar');
  if(m?.deferRosterTransactions!==undefined&&(m.deferRosterTransactions!==true||m.historicalRosterBalance||m.organizationLimit!==175))throw new USRuleError('contract');
  if(m?.historicalRosterBalance!==undefined&&(m.historicalRosterBalance!==true||!m.cpuOnly||m.organizationLimit!==175))throw new USRuleError('contract');
  if(!m||m.version!==1||!m.seed||!Number.isSafeInteger(m.year)||!validISODate(m.openingDate)||!integer(m.round)||typeof m.closed!=='boolean'||!m.budgets[m.userClubId]||new Set(m.order).size!==m.order.length||m.order.length!==Object.keys(m.talks).length||!Array.isArray(m.decisions))throw new USRuleError('contract');
  for(const b of Object.values(m.budgets)){if(!integer(b.payrollLimitUSD)||!integer(b.cashUSD)||Object.entries(b.committedPayroll).some(([y,n])=>!/^\d{4}$/.test(y)||!integer(n)))throw new USRuleError('contract');if(b.rosterMinimumReservations)validateUSPayrollReservations(b.rosterMinimumReservations);}
  for(const [id,q] of Object.entries(m.qualifyingOfferReservations??{}))if(!m.talks[id]||!isOpen(m.talks[id]!)||q.clubId!==m.talks[id]!.formerClub.clubId||!m.budgets[q.clubId]||!integer(q.annualUSD)||q.annualUSD<MAJOR_MINIMUM_USD_2026)throw new USRuleError('contract');
  if(m.cpuOnly!==undefined&&typeof m.cpuOnly!=='boolean'||m.organizationLimit!==undefined&&(!integer(m.organizationLimit)||m.organizationLimit<1)||[m.pendingCompensation,m.pendingRoster].some(rows=>rows!==undefined&&(!Array.isArray(rows)||new Set(rows).size!==rows.length||rows.some(id=>!m.talks[id]||!isOpen(m.talks[id]!)))))throw new USRuleError('contract');
  for(const id of m.order){
    const t=m.talks[id];if(!t||t.id!==id||!t.formerClub||!Number.isSafeInteger(t.formerClub.continuousClubSince)||![t.ask,t.floor,t.loyalty,t.patience].every(Number.isFinite)||t.ask<=0||t.floor<=0||t.loyalty<0||t.patience<0||t.decideOn!==undefined&&!integer(t.decideOn)||t.signed&&t.unsigned)throw new USRuleError('contract');
    validateUSFAOffer(t.price);for(const [club,o] of Object.entries(t.offers)){if(!m.budgets[club])throw new USRuleError('clubs');validateUSFAOffer(o);}
    for(const c of Object.keys(m.budgets)){
      const q=t.compensation[c];if(!q||!['clear','pending','resolved'].includes(q.status)||q.status==='resolved'&&!q.receiptId||q.status==='pending'&&!q.reason)throw new USRuleError('contract');
    }
  }
}

export function openUSFreeAgency(personnel:USPersonnel,book:USAnnualContractBook,input:OpenUSFreeAgencyInput):USFAMarket {
  validatePersonnel(personnel);validateUSAnnualContractBook(book);
  const m:USFAMarket={version:1,seed:input.seed,year:input.year,userClubId:input.userClubId,openingDate:input.openingDate,round:0,closed:false,order:[],talks:{},budgets:structuredClone(input.budgets),decisions:[],...(input.cpuOnly?{cpuOnly:true}:{}),...(input.organizationLimit===undefined?{}:{organizationLimit:input.organizationLimit})};
  if(input.qualifyingOfferReservations)m.qualifyingOfferReservations=structuredClone(input.qualifyingOfferReservations);
  if(input.historicalRosterBalance)m.historicalRosterBalance=true;
  if(input.deferRosterTransactions)m.deferRosterTransactions=true;
  if(Object.keys(m.budgets).some(id=>!personnel.rights[id]))throw new USRuleError('clubs');
  const ids=Object.keys(input.formerClubs).sort((a,b)=>marketSalary(personnel.players[b]?.scouting.current??0)-marketSalary(personnel.players[a]?.scouting.current??0)||a.localeCompare(b,'en'));
  for(const id of ids){
    const p=personnel.players[id];if(input.freeAgentContractKinds[id]!=='major'||!p||p.status!=='freeAgent'||p.teamId!==null||!personnel.careers[id])throw new USRuleError('contract');
    const {random:r,war,...valuation}=quoteUSFAPlayer(input.seed,input.year,p),price=valuation.price;
    const t:USFATalk={id,formerClub:structuredClone(input.formerClubs[id]!),...valuation,offers:{},interest:{},compensation:structuredClone(input.compensation[id]??{})};
    for(const clubId of Object.keys(m.budgets).sort()){
      if(clubId===m.userClubId&&!m.cpuOnly)continue;
      const own=clubId===t.formerClub.clubId,gain=improvement(personnel,clubId,id),budget=m.budgets[clubId]!;
      let chance=own?(keepValue(p,input.year)>=FA.ai.keepOwn.value?FA.ai.keepOwn.chance:MARKET.stay*(ageIn(p,input.year)<=32?1:0.8)*0.6):MARKET.interest.base+gain*MARKET.interest.perGain;
      if(!own&&budget.payrollLimitUSD-(budget.committedPayroll[String(input.year)]??0)<price.annualUSD)chance*=MARKET.interest.overCap;
      if(!own&&ageIn(p,input.year)>=34)chance*=0.6;
      chance=Math.max(0,Math.min(own?1:MARKET.interest.max,chance));
      if(r()>=chance)continue;
      const need=Math.max(0.8,Math.min(1.25,0.9+gain*0.02));
      t.interest[clubId]={enter:own?Math.floor(r()*2):Math.floor(r()**2*(war>=3?3:7)),open:lerp(FA.ai.open,r())*need,most:lerp(FA.ai.most,r())*need};
    }
    m.talks[id]=t;m.order.push(id);
  }
  validateUSFAMarket(m);return m;
}
export function submitUSFAOffer(market:USFAMarket,id:string,clubId:string,offer:USFAOffer):USFAMarket {
  validateUSFAMarket(market);validateUSFAOffer(offer);
  if(market.cpuOnly||market.pendingCompensation?.includes(id)||market.pendingRoster?.includes(id)||market.closed||clubId!==market.userClubId||!market.talks[id]||!isOpen(market.talks[id]!)||!usFAOfferFits(market,id,clubId,offer))throw new USRuleError('contract');
  const m=structuredClone(market);m.talks[id]!.offers[clubId]=structuredClone(offer);m.decisions.push({round:m.round,date:usFADate(m),id,clubId,kind:'offer',offer:structuredClone(offer)});return m;
}
export function withdrawUSFAOffer(market:USFAMarket,id:string,clubId:string):USFAMarket {
  validateUSFAMarket(market);if(market.cpuOnly||market.pendingCompensation?.includes(id)||market.pendingRoster?.includes(id)||market.closed||clubId!==market.userClubId||!market.talks[id]||!isOpen(market.talks[id]!))throw new USRuleError('contract');
  const m=structuredClone(market);delete m.talks[id]!.offers[clubId];m.decisions.push({round:m.round,date:usFADate(m),id,clubId,kind:'withdraw'});return m;
}
export function usFAResponse(market:USFAMarket,id:string,clubId=market.userClubId):{state:'unsigned'|'signed'|'noOffer'|'great'|'ok'|'short'|'far';ratio?:number;behind?:number;compensation?:USFACompensation} {
  const t=market.talks[id];if(!t)throw new USRuleError('contract');
  if(t.signed)return {state:'signed'};if(t.unsigned)return {state:'unsigned'};
  const o=t.offers[clubId];if(!o)return {state:'noOffer'};
  const u=usFAUtility(t,clubId,o),ratio=u/t.floor,best=leader(t);
  return {state:ratio>=FA.overwhelm?'great':ratio>=1?'ok':ratio>=0.9?'short':'far',ratio,...(best&&best.clubId!==clubId&&best.u>u?{behind:best.u/u-1}:{}),compensation:t.compensation[clubId]};
}
export function resolveUSFACompensation(market:USFAMarket,id:string,clubId:string,receiptId:string):USFAMarket {
  validateUSFAMarket(market);if(!receiptId||!market.talks[id]?.compensation[clubId]||!isOpen(market.talks[id]!))throw new USRuleError('contract');
  const m=structuredClone(market);m.talks[id]!.compensation[clubId]={status:'resolved',receiptId};m.decisions.push({round:m.round,date:usFADate(m),id,clubId,kind:'compensationResolved',receiptId});return m;
}
/** One original negotiation round. Equal input JSON yields equal bids/signings, including
 * after save/load. A missing QO resolution is reported and never silently discarded. */
export function advanceUSFARound(personnel:USPersonnel,book:USAnnualContractBook,market:USFAMarket,assignmentGate?:USFASigningGate):{personnel:USPersonnel;book:USAnnualContractBook;market:USFAMarket;blocked:{id:string;clubId:string;reason:string}[]} {
  validatePersonnel(personnel);validateUSAnnualContractBook(book);validateUSFAMarket(market);if(market.closed)throw new USRuleError('contract');
  let p=personnel,b=book;const m=structuredClone(market),blocked:{id:string;clubId:string;reason:string}[]=[],signings:USAnnualFreeAgentSigning[]=[],reservedSlots:Record<string,number>={};
  const capacity=m.historicalRosterBalance?historicalUSSigningCapacity(personnel):null;
  const pending=new Set([...(m.pendingCompensation??[]),...(m.pendingRoster??[])]),resuming=pending.size>0;
  const {day,previous,last}=usFAMarketTiming(m),r=rng(`${m.seed}|us-fa-round|${m.year}|${m.round}`);
  const scaled=(t:USFATalk,k:number):USFAOffer=>({...t.price,annualUSD:Math.max(MAJOR_MINIMUM_USD_2026,Math.round(t.price.annualUSD*k))});
  for(const id of m.order){
    const t=m.talks[id]!;if(!isOpen(t))continue;
    if(resuming)continue;
    if(p.players[id]?.status!=='freeAgent'||p.players[id]?.teamId!==null)throw new USRuleError('contract');
    const lead=t.decideOn!==undefined?leader(t):null;
    for(const club of Object.keys(t.interest).sort()){
      const it=t.interest[club]!,bid=t.offers[club];
      if(capacity&&!capacity.fits(club,id)||!m.deferRosterTransactions&&m.organizationLimit!==undefined&&p.rights[club]!.length+usFAQORosterReservations(m,club,id)>=m.organizationLimit||bid&&!usFAOfferFits(m,id,club,bid)){delete t.offers[club];continue;}
      if(!bid){
        if(m.round<it.enter)continue;
        if(club!==t.formerClub.clubId&&improvement(p,club,id)<-3&&r()<0.6){delete t.interest[club];continue;}
        const o=scaled(t,it.open);if(usFAOfferFits(m,id,club,o))t.offers[club]=o;
      }else{
        const now=usFAOfferValue(bid)/usFAOfferValue(t.price),k=lead&&lead.clubId!==club&&r()<FA.ai.raise?now*(lead.u/usFAUtility(t,club,bid))*(1.01+r()*0.04):!lead&&r()<FA.ai.nudge?now*(1+lerp(FA.ai.step,r())):0;
        if(k&&(k<=it.most||now<it.most)){const o=scaled(t,Math.min(k,it.most));if(usFAOfferFits(m,id,club,o))t.offers[club]=o;}
      }
    }
  }
  for(const id of m.order){
    const t=m.talks[id]!;if(!isOpen(t))continue;
    if(resuming&&!pending.has(id))continue;
    let best=leader(t);
    while(best&&(capacity&&!capacity.fits(best.clubId,id)||!m.deferRosterTransactions&&m.organizationLimit!==undefined&&p.rights[best.clubId]!.length+(reservedSlots[best.clubId]??0)+usFAQORosterReservations(m,best.clubId,id)>=m.organizationLimit||!usFAOfferFits(m,id,best.clubId,t.offers[best.clubId]!))){delete t.offers[best.clubId];best=leader(t);}
    let shouldSign=!!best&&(last||best.u>=t.floor*FA.overwhelm);
    if(best&&!shouldSign&&best.u>=t.floor){if(t.decideOn===undefined)t.decideOn=day+t.patience;else if(day>=t.decideOn)shouldSign=true;}
    if(best&&shouldSign){
      const q=t.compensation[best.clubId]!;
      if(best.clubId!==t.formerClub.clubId&&q.status==='pending'){blocked.push({id,clubId:best.clubId,reason:q.reason});continue;}
      if((p.reserve40[best.clubId]?.length??40)+(reservedSlots[best.clubId]??0)+usFAQORosterReservations(m,best.clubId,id)>=40){blocked.push({id,clubId:best.clubId,reason:'roster40'});continue;}
      if(m.organizationLimit!==undefined&&p.rights[best.clubId]!.length+(reservedSlots[best.clubId]??0)+usFAQORosterReservations(m,best.clubId,id)>=m.organizationLimit){blocked.push({id,clubId:best.clubId,reason:'organization175'});continue;}
      const offer=t.offers[best.clubId]!,career=p.careers[id]!,contract:USDContract={clubId:best.clubId,kind:'major',signedYear:m.year,signedOn:usFADate(m),majorSalaryGuaranteed:true,signingBonusUSD:offer.bonusUSD,noTrade:offer.noTrade,waivedExpansionProtection:false,salaries:Array.from({length:offer.years},(_,i)=>({year:m.year+i,majorUSD:offer.annualUSD,minorWeeklyUSD:0,minorAnnualUSD:fortyManMinorMinimum(serviceTotal(career.service).total>0,career.majorContractStartYears.some(y=>y<m.year))}))};
      const signing={id,contract,...(best.clubId===t.formerClub.clubId?{continuousClubSince:t.formerClub.continuousClubSince}:{})};
      if(m.assignmentRequired&&!assignmentGate?.(signing)){blocked.push({id,clubId:best.clubId,reason:'assignment'});continue;}
      signings.push(signing);
      reservedSlots[best.clubId]=(reservedSlots[best.clubId]??0)+1;
      capacity?.accept(best.clubId,id);
      t.signed={clubId:best.clubId,date:usFADate(m),round:m.round,offer:structuredClone(offer)};
      if(m.qualifyingOfferReservations)delete m.qualifyingOfferReservations[id];
      const budget=m.budgets[best.clubId]!;budget.cashUSD-=offer.bonusUSD;for(let n=0;n<offer.years;n++){budget.committedPayroll[String(m.year+n)]=(budget.committedPayroll[String(m.year+n)]??0)+offer.annualUSD;consumeUSPayrollReservation(budget.rosterMinimumReservations,m.year+n);}
      m.decisions.push({round:m.round,date:usFADate(m),id,clubId:best.clubId,kind:'signed',offer:structuredClone(offer)});
    }else if(last){t.unsigned=true;m.decisions.push({round:m.round,date:usFADate(m),id,clubId:'',kind:'unsigned'});}
    else if(!best||best.u<t.floor){
      delete t.decideOn;
      if(Object.keys(t.offers).length<3)t.floor*=1-((ageIn(p.players[id]!,m.year)>=33?FA.coolOld:FA.coolPerWeek)*(day-previous))/7;
      if(best)t.floor-=(t.floor-best.u)*FA.meet;t.floor=Math.max(t.ask*FA.floorMin,t.floor);
    }
  }
  // Resolve pending compensation on the same round; no rerolled RNG or lost player response.
  delete m.pendingCompensation;delete m.pendingRoster;
  // Late releases can enter while this final bidding pass is suspended for a
  // different player's roster work. They remain available as unsigned players.
  if(last&&!blocked.length)for(const id of m.order){const t=m.talks[id]!;if(isOpen(t)){t.unsigned=true;m.decisions.push({round:m.round,date:usFADate(m),id,clubId:'',kind:'unsigned'});}}
  if(!blocked.length)finishUSFAMarketRound(m);
  else{
    const roster=blocked.filter(row=>['roster40','organization175','assignment'].includes(row.reason)).map(row=>row.id),compensation=blocked.filter(row=>!['roster40','organization175','assignment'].includes(row.reason)).map(row=>row.id);
    if(roster.length)m.pendingRoster=roster;if(compensation.length)m.pendingCompensation=compensation;
  }
  if(signings.length)({personnel:p,book:b}=signUSAnnualFreeAgents(p,b,signings));
  validatePersonnel(p);validateUSAnnualContractBook(b);validateUSFAMarket(m);return {personnel:p,book:b,market:m,blocked};
}
