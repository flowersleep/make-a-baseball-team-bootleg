/** Live roster transactions. CBA XIX/XX rights are explicit player decisions, never the
 * historical F1 automatic-consent policy. A blocked action keeps both ownership and the
 * game roster unchanged and can be resumed from the saved request and evidence. */
import {addCalendarDays,validISODate} from './calendar';
import {validateUSSeptemberMinimum,type USSeptemberMinimumReceipt} from './september-budget';
import {selectedMajorContract,validatePersonnel,validateUSDContract,type USPersonnel, type USDContract} from './personnel';
import {US_LEVELS,type USLevel,type USOrganization} from './player-supply';
import {optionEligibility,recallEligible,type USRole} from './roster';
import {MINOR_LEVELS,USRuleError,type MinorLevel} from './types';
import {keepValue,isPitcher} from '../../league/players';
import {TRADES} from '../../league/tuning';
import {validateUSRule5ReturnNotice,usRule5ReturnClearance,type USRule5ReturnNotice} from './rule5-return-notice';
import {validateUSRule5Trials,type USRule5Trial} from './rule5-trial';
import {validateUSRule5SalaryShare,type USRule5SalaryShare} from './rule5-return-salary';

export interface USRosterPlayerFacts {
  role:USRole;injured:boolean;majorServiceDays:number;
  optionYearsUsed:number;optionYearChargedThisSeason:boolean;fullProfessionalSeasons:number;
  assignmentsThisSeason:number;daysSinceLastOption:number|null;
  previousOutrights:number;superTwoLastSeason:boolean;
}
export interface USAssignmentConsent {
  id:string;playerId:string;clubId:string;level:MinorLevel;kind:'option'|'outright';
  noticeAt:string;respondedAt:string;decision:'accept'|'refuse'|'electFreeAgency';
  /** XX(D)(3): required if electing FA forfeits termination pay. */
  forfeitsTerminationPay:boolean;associationConfirmation?:string;
}
export interface USWaiverNotice {
  id:string;playerId:string;clubId:string;kind:'outright'|'release';
  requestedAt:string;claimsCloseAt:string;validThrough:string;noticeReceiptId:string;
  /** Exact waiver-bulletin priority, including any evidenced tie adjudication. */
  priority:string[];priorityReceiptId:string;
  responses:Record<string,{decision:'claim'|'pass';at:string;receiptId:string;receivingMajor?:string[]}>;
  resolved?:{date:string;winner:string|null;receiptId:string};
}
export interface USReleasedObligation {
  id:string;playerId:string;clubId:string;date:string;contract:USDContract;
  /** Audited termination/guarantee settlement. It may be zero only when a receipt says so. */
  settlementReceiptId:string;amountUSD:number;
}
export type USRosterCommand=
 |{requestId:string;date:string;kind:'activateNewContract';id:string}
 |{requestId:string;date:string;kind:'select';id:string;activate:boolean}
 |{requestId:string;date:string;kind:'option';id:string;level:MinorLevel;consentId?:string}
 |{requestId:string;date:string;kind:'minorAssignment';id:string;level:MinorLevel}
 |{requestId:string;date:string;kind:'minorTransfer';id:string;level:MinorLevel;consentId?:string}
 |{requestId:string;date:string;kind:'recall';id:string;exception:'none'|'injuryReplacement'|'doubleheader';exceptionReceiptId?:string}
 |{requestId:string;date:string;kind:'designate';id:string}
 |{requestId:string;date:string;kind:'outright';id:string;level:MinorLevel;waiverId:string;consentId?:string}
 |{requestId:string;date:string;kind:'claim';id:string;waiverId:string;clubId:string;activate:boolean;assignmentConsentReceiptId?:string;financialReceiptId:string;claimFeeUSD:number}
 |{requestId:string;date:string;kind:'rule5Return';id:string;noticeId:string;level:MinorLevel;financialReceiptId:string;salaryShare:USRule5SalaryShare}
 |{requestId:string;date:string;kind:'release';id:string;waiverId:string;settlementReceiptId:string;amountUSD:number}
 |{requestId:string;date:string;kind:'electFreeAgency';id:string;consentId:string;settlementReceiptId:string;amountUSD:number};
export interface USRosterTransactionEvent {
  requestId:string;date:string;id:string;kind:USRosterCommand['kind'];fromClub:string;toClub:string|null;
  fromLevel:USLevel|null;toLevel:USLevel|null;preparationException?:true;
  consentId?:string;waiverId?:string;financialReceiptId?:string;
}
export interface USRosterTransactionBook {
  version:1;events:USRosterTransactionEvent[];pending:Record<string,USRosterCommand>;
  designated:Record<string,{clubId:string;from:string;deadline:string;requestId:string}>;
  consents:Record<string,USAssignmentConsent>;waivers:Record<string,USWaiverNotice>;
  releasedObligations:USReleasedObligation[];
  septemberMinimums?:Record<string,USSeptemberMinimumReceipt>;
  /** Formal Rule5 responses survive a save and the winter/season handoff. */
  rule5Returns?:Record<string,USRule5ReturnNotice>;
  rule5Trials?:Record<string,USRule5Trial>;
  rule5Transfers?:Record<string,{requestId:string;date:string;financialReceiptId:string;contract:USDContract;salaryShare:USRule5SalaryShare}>;
}
export const emptyUSRosterTransactionBook=():USRosterTransactionBook=>({version:1,events:[],pending:{},designated:{},consents:{},waivers:{},releasedObligations:[]});
export interface USRosterTransactionContext {
  /** The caller observes the previous roster through this date before committing a change. */
  payrollObservedThrough:string|null;registrationObservedThrough:string|null;
  year:number;regularOpening:string;regularClosing:string;offseason:boolean;
  trainingReserveClubIds:string[];twoWayQualifiedIds:string[];facts:USRosterPlayerFacts;
  rule5Restricted?:boolean;
  /** Only the matching saved return notice can authorize a player's FA election. */
  rule5ReturnNoticeId?:string;
}
export type USRosterTransactionBlock='consent'|'consentRefused'|'waivers'|'waiverPending'|'waiverClaimed'|'roster40'|'activeLimit'|'recallWait'|'injured'|'releaseSettlement'|'assignmentConsent'|'dfaDeadline'|'registrationClock'|'rule5Return';
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const instant=(s:string)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s));
const dayOf=(s:string)=>s.slice(0,10);
/** CBA XIX(G), excluding December 25 through January 1 from the seven-day clock. */
export function usDesignationDeadline(date:string):string {
  if(!validISODate(date))throw new USRuleError('calendar');let day=date,count=0;
  while(count<7){day=addCalendarDays(day,1);const md=day.slice(5);if(md<'12-25'&&md!=='01-01')count++;}return day;
}
export function validateUSRosterTransactionBook(book:USRosterTransactionBook):void {
  if(!book||book.version!==1||!Array.isArray(book.events)||!book.pending||!book.designated||!book.consents||!book.waivers||!Array.isArray(book.releasedObligations)||new Set(book.events.map(e=>e.requestId)).size!==book.events.length)throw new USRuleError('roster');
  for(const [requestId,r] of Object.entries(book.septemberMinimums??{})){
    validateUSSeptemberMinimum(r);const event=book.events.find(e=>e.requestId===requestId);
    if(!event||event.kind!=='select'||event.id!==r.playerId||event.date!==r.date||event.fromClub!==r.clubId||event.toClub!==r.clubId||event.toLevel!=='MLB')throw new USRuleError('contract');
  }
  for(const [id,d] of Object.entries(book.designated))if(!id||!d.clubId||!d.requestId||!validISODate(d.from)||d.deadline!==usDesignationDeadline(d.from))throw new USRuleError('calendar');
  for(const [id,c] of Object.entries(book.consents))if(id!==c.id||!c.playerId||!c.clubId||!MINOR_LEVELS.includes(c.level)||!['option','outright'].includes(c.kind)||!instant(c.noticeAt)||!instant(c.respondedAt)||Date.parse(c.respondedAt)-Date.parse(c.noticeAt)<86400000||!['accept','refuse','electFreeAgency'].includes(c.decision)||typeof c.forfeitsTerminationPay!=='boolean'||c.decision==='electFreeAgency'&&c.forfeitsTerminationPay&&!c.associationConfirmation)throw new USRuleError('contract');
  for(const [id,w] of Object.entries(book.waivers)){
    if(id!==w.id||!w.playerId||!w.clubId||!['outright','release'].includes(w.kind)||!instant(w.requestedAt)||!instant(w.claimsCloseAt)||Date.parse(w.claimsCloseAt)<=Date.parse(w.requestedAt)||!validISODate(w.validThrough)||w.validThrough<dayOf(w.claimsCloseAt)||!w.noticeReceiptId||!w.priorityReceiptId||new Set(w.priority).size!==w.priority.length||w.priority.includes(w.clubId))throw new USRuleError('contract');
    for(const [club,r] of Object.entries(w.responses))if(!w.priority.includes(club)||!['claim','pass'].includes(r.decision)||!instant(r.at)||Date.parse(r.at)<Date.parse(w.requestedAt)||Date.parse(r.at)>Date.parse(w.claimsCloseAt)||!r.receiptId)throw new USRuleError('contract');
    for(const r of Object.values(w.responses))if(r.receivingMajor!==undefined&&(r.decision!=='claim'||!Array.isArray(r.receivingMajor)||![26,28].includes(r.receivingMajor.length)||new Set(r.receivingMajor).size!==r.receivingMajor.length||r.receivingMajor.some(id=>typeof id!=='string'||!id)))throw new USRuleError('roster');
    if(w.resolved&&(!validISODate(w.resolved.date)||w.resolved.date<dayOf(w.claimsCloseAt)||w.resolved.date>w.validThrough||!w.resolved.receiptId||w.priority.some(c=>!w.responses[c])||w.resolved.winner!==(w.priority.find(c=>w.responses[c]!.decision==='claim')??null)))throw new USRuleError('contract');
  }
  for(const r of book.releasedObligations)if(!r.id||!r.playerId||!r.clubId||!validISODate(r.date)||!r.settlementReceiptId||!integer(r.amountUSD))throw new USRuleError('contract');
  if(book.rule5Trials)validateUSRule5Trials(book.rule5Trials);
  const returnWaivers=new Set<string>();
  for(const [id,n] of Object.entries(book.rule5Returns??{})){
    validateUSRule5ReturnNotice(n);
    const w=book.waivers[n.waiverId],c=n.playerResponse?book.consents[n.playerResponse.consentId]:undefined;
    if(id!==n.id||returnWaivers.has(n.waiverId)||!w||w.kind!=='outright'||w.playerId!==n.playerId||w.clubId!==n.fromClub||!w.resolved||w.resolved.winner!==null||!w.priority.includes(n.originalClub)||Date.parse(n.openedAt)<Date.parse(w.claimsCloseAt)||dayOf(n.openedAt)<w.resolved.date||dayOf(n.openedAt)>w.validThrough)throw new USRuleError('contract');
    if(n.playerResponse&&(!c||c.kind!=='outright'||c.playerId!==n.playerId||c.clubId!==n.fromClub||Date.parse(c.noticeAt)<Date.parse(n.openedAt)||c.decision!==n.playerResponse.decision||c.respondedAt!==n.playerResponse.respondedAt))throw new USRuleError('contract');
    returnWaivers.add(n.waiverId);
  }
  for(const [noticeId,r] of Object.entries(book.rule5Transfers??{})){
    validateUSDContract(r.contract);
    const n=book.rule5Returns?.[noticeId],e=book.events.find(e=>e.requestId===r.requestId),share=r.salaryShare;validateUSRule5SalaryShare(share);
    if(!n||usRule5ReturnClearance(n)!=='accepted'||!validISODate(r.date)||r.date<dayOf(n.clubResponse!.at)||share.noticeId!==noticeId||share.playerId!==n.playerId||share.originalClub!==n.originalClub||share.returningClub!==n.fromClub||share.selectedOn!==n.selectedOn||share.from!==r.date||!r.financialReceiptId||r.contract.kind!=='major'||r.contract.clubId!==n.fromClub||!e||e.kind!=='rule5Return'||e.date!==r.date||e.id!==n.playerId||e.fromClub!==n.fromClub||e.toClub!==n.originalClub||e.financialReceiptId!==r.financialReceiptId||e.toLevel!==share.returnedLevel)throw new USRuleError('contract');
  }
}
export function recordUSAssignmentConsent(book:USRosterTransactionBook,consent:USAssignmentConsent):USRosterTransactionBook {
  validateUSRosterTransactionBook(book);if(book.consents[consent.id])throw new USRuleError('contract');
  const next=structuredClone(book);next.consents[consent.id]=structuredClone(consent);validateUSRosterTransactionBook(next);return next;
}
export function requestUSRosterWaivers(personnel:USPersonnel,book:USRosterTransactionBook,notice:Omit<USWaiverNotice,'responses'|'resolved'>):USRosterTransactionBook {
  validatePersonnel(personnel);validateUSRosterTransactionBook(book);
  const other=Object.keys(personnel.rights).filter(c=>c!==notice.clubId);
  if(book.waivers[notice.id]||personnel.contracts[notice.playerId]?.clubId!==notice.clubId||other.length!==notice.priority.length||other.some(c=>!notice.priority.includes(c)))throw new USRuleError('contract');
  const d=book.designated[notice.playerId];if(d&&dayOf(notice.claimsCloseAt)>d.deadline)throw new USRuleError('calendar');
  const next=structuredClone(book);next.waivers[notice.id]={...structuredClone(notice),responses:{}};validateUSRosterTransactionBook(next);return next;
}
export function recordUSWaiverResponse(book:USRosterTransactionBook,waiverId:string,clubId:string,response:USWaiverNotice['responses'][string]):USRosterTransactionBook {
  validateUSRosterTransactionBook(book);const old=book.waivers[waiverId];if(!old||old.resolved||old.responses[clubId])throw new USRuleError('contract');
  const next=structuredClone(book);next.waivers[waiverId]!.responses[clubId]=structuredClone(response);validateUSRosterTransactionBook(next);return next;
}
export function resolveUSRosterWaivers(book:USRosterTransactionBook,waiverId:string,date:string,receiptId:string):USRosterTransactionBook {
  validateUSRosterTransactionBook(book);const old=book.waivers[waiverId];if(!old||old.resolved||old.priority.some(c=>!old.responses[c]))throw new USRuleError('contract');
  const next=structuredClone(book);next.waivers[waiverId]!.resolved={date,winner:old.priority.find(c=>old.responses[c]!.decision==='claim')??null,receiptId};validateUSRosterTransactionBook(next);return next;
}
function location(orgs:Record<string,USOrganization>,club:string,id:string):USLevel|null {return US_LEVELS.find(l=>orgs[club]?.[l].includes(id))??null;}
function remove(orgs:Record<string,USOrganization>,id:string):void {for(const org of Object.values(orgs))for(const l of US_LEVELS)org[l]=org[l].filter(p=>p!==id);}
/** A roster command mutates one player, contract and career. Preserve the source
 * snapshot without cloning every retired/unsigned player's complete game history
 * for every waiver. Untouched player data and identity records remain read-only. */
function copyPersonnelForRosterChange(s:USPersonnel,id:string):USPersonnel {
 return {...s,players:{...s.players,[id]:structuredClone(s.players[id]!)},careers:{...s.careers,[id]:structuredClone(s.careers[id]!)},contracts:{...s.contracts,[id]:structuredClone(s.contracts[id]!)},rights:Object.fromEntries(Object.entries(s.rights).map(([club,ids])=>[club,[...ids]])),reserve40:Object.fromEntries(Object.entries(s.reserve40).map(([club,ids])=>[club,[...ids]]))};
}
/** A waiver claim proposal uses the source waiver margin/public keepValue, plus audited
 * full remaining obligations. It never creates debt or decides an individual consent. */
export function proposeUSCPUWaiverClaim(personnel:USPersonnel,id:string,clubId:string,year:number,budget:{payrollLimitUSD:number;committedPayroll:Record<string,number>;cashUSD:number;claimFeeUSD:number}):'claim'|'pass' {
  const p=personnel.players[id],contract=personnel.contracts[id],ids=personnel.reserve40[clubId];
  if(!p||!contract||!ids||![budget.payrollLimitUSD,budget.cashUSD,budget.claimFeeUSD].every(integer))throw new USRuleError('contract');
  if(budget.claimFeeUSD>budget.cashUSD||contract.salaries.some(r=>r.year>=year&&(budget.committedPayroll[r.year]??0)+r.majorUSD>budget.payrollLimitUSD))return 'pass';
  const weakest=ids.length?Math.min(...ids.map(p=>keepValue(personnel.players[p]!,year))):-Infinity;
  return keepValue(p,year)>=weakest+TRADES.waiverMargin?'claim':'pass';
}
type TransactionInput=[USPersonnel,Record<string,USOrganization>,USRosterTransactionBook,USRosterCommand,USRosterTransactionContext];
export function applyUSRosterTransaction(...input:TransactionInput){return executeUSRosterTransaction(...input)}
/** A private batch visits unchanged personnel snapshots many times. Cache only
 * within this synchronous executor; every newly produced personnel object still
 * receives the complete validation. No cache crosses a turn or saved-state edit. */
export function createUSRosterBatchExecutor(){
 const validated=new WeakSet<USPersonnel>();
 return (...input:TransactionInput)=>executeUSRosterTransaction(...input,validated);
}
function executeUSRosterTransaction(personnel:USPersonnel,organizations:Record<string,USOrganization>,transactions:USRosterTransactionBook,command:USRosterCommand,context:USRosterTransactionContext,validated?:WeakSet<USPersonnel>):{
  personnel:USPersonnel;organizations:Record<string,USOrganization>;transactions:USRosterTransactionBook;blocked:USRosterTransactionBlock[];
  optionExit?:{id:string;date:string;kind:'outright'|'unconditionalRelease'};
} {
  if(!validated?.has(personnel)){validatePersonnel(personnel);validated?.add(personnel)}validateUSRosterTransactionBook(transactions);
  const old=personnel.contracts[command.id],player=personnel.players[command.id],career=personnel.careers[command.id],f=context.facts;
  if(!command.requestId||!old||!player||!career||!validISODate(command.date)||!Number.isSafeInteger(context.year)||!validISODate(context.regularOpening)||!validISODate(context.regularClosing)||context.regularOpening>context.regularClosing||!f||![f.majorServiceDays,f.optionYearsUsed,f.fullProfessionalSeasons,f.assignmentsThisSeason,f.previousOutrights].every(integer)||f.daysSinceLastOption!==null&&!integer(f.daysSinceLastOption)||typeof f.injured!=='boolean'||transactions.events.some(e=>e.requestId===command.requestId))throw new USRuleError('roster');
  const club=old.clubId,fromLevel=location(organizations,club,command.id),forty=personnel.reserve40[club]!.includes(command.id),exempt=context.trainingReserveClubIds.includes(club);
  const t=structuredClone(transactions),blocked:USRosterTransactionBlock[]=[];
  const stop=(reason:USRosterTransactionBlock)=>{t.pending[command.requestId]=structuredClone(command);blocked.push(reason);return {personnel,organizations,transactions:t,blocked};};
  if(context.rule5Restricted&&['option','minorTransfer','outright','release','electFreeAgency'].includes(command.kind)){
    const n=context.rule5ReturnNoticeId?t.rule5Returns?.[context.rule5ReturnNoticeId]:undefined;
    // An election after formal return notification is distinct from a club's
    // permission to option/release the player. The ordinary rights/pay checks
    // below still apply, and no club acceptance can override a player refusal.
    const elected=command.kind==='electFreeAgency'&&n&&n.playerId===command.id&&n.fromClub===club&&usRule5ReturnClearance(n)==='playerElectedFreeAgency'&&n.playerResponse!.consentId===command.consentId&&dayOf(n.playerResponse!.clubNotifiedAt)<=command.date;
    if(!elected)return stop('rule5Return');
  }
  // All these roster changes take effect before the date's game. No retroactive ledger edits.
  if(context.payrollObservedThrough!==addCalendarDays(command.date,-1)||context.registrationObservedThrough!==null&&context.registrationObservedThrough>=command.date)return stop('registrationClock');
  const overdue=Object.entries(t.designated).find(([,d])=>command.date>d.deadline);if(overdue)return stop('dfaDeadline');
  const consent=(kind:'option'|'outright',level:MinorLevel,id?:string):USAssignmentConsent|undefined=>{
    const c=id?t.consents[id]:undefined;if(!c)return undefined;
    const maxNotice=context.offseason||f.optionYearsUsed>=(f.fullProfessionalSeasons<5?4:3)?8:4;
    if(c.playerId!==command.id||c.clubId!==club||c.kind!==kind||c.level!==level||dayOf(c.respondedAt)>command.date||dayOf(c.noticeAt)<addCalendarDays(command.date,-maxNotice))throw new USRuleError('contract');return c;
  };
  const waiver=(id:string,kind:'outright'|'release')=>{const w=t.waivers[id];if(!w||w.kind!==kind||w.playerId!==command.id||w.clubId!==club||command.date>w.validThrough)throw new USRuleError('contract');return w;};
  let toClub:string|null=club,toLevel:USLevel|null=fromLevel,optionExit:{id:string;date:string;kind:'outright'|'unconditionalRelease'}|undefined;
  if(command.kind==='activateNewContract'){
    if(old.kind!=='major'||old.signedOn!==command.date||!forty||fromLevel!==null||t.designated[command.id])throw new USRuleError('roster');
    toLevel='MLB';
  }else if(command.kind==='option'){
    if(!MINOR_LEVELS.includes(command.level)||!forty||fromLevel!==null&&fromLevel!=='MLB'&&!context.offseason||t.designated[command.id])throw new USRuleError('roster');
    if(!exempt){
      const c=consent('option',command.level,command.consentId),eligibility=optionEligibility({...f,on40:forty,active:true,consents:c?.decision==='accept'});
      if(f.injured)return stop('injured');if(c&&c.decision!=='accept')return stop('consentRefused');
      if(eligibility==='consent')return stop('consent');if(eligibility==='waivers')return stop('waivers');if(eligibility!=='allowed')throw new USRuleError('roster');
    }
    toLevel=command.level;
  }else if(command.kind==='recall'){
    if(!forty||fromLevel===null&&!context.offseason||fromLevel==='MLB'||t.designated[command.id])throw new USRuleError('roster');
    if(f.injured)return stop('injured');
    if(command.exception!=='none'&&!command.exceptionReceiptId)throw new USRuleError('contract');
    if(!exempt&&!context.offseason&&(f.daysSinceLastOption===null||!recallEligible(f.role,f.daysSinceLastOption,command.exception)))return stop('recallWait');
    toLevel='MLB';
  }else if(command.kind==='minorTransfer'){
    if(!MINOR_LEVELS.includes(command.level)||!fromLevel||fromLevel==='MLB'||fromLevel===command.level||!forty||t.designated[command.id])throw new USRuleError('roster');
    if(!exempt&&f.majorServiceDays>=5*172){
      const c=consent('option',command.level,command.consentId);if(!c)return stop('consent');if(c.decision!=='accept')return stop('consentRefused');
    }
    toLevel=command.level;
  }else if(command.kind==='minorAssignment'){
    if(!MINOR_LEVELS.includes(command.level)||forty||t.designated[command.id])throw new USRuleError('roster');
    toLevel=command.level;
  }else if(command.kind==='select'){
    if(forty||t.designated[command.id])throw new USRuleError('roster');
    if(personnel.reserve40[club]!.length>=40)return stop('roster40');toLevel=command.activate?'MLB':fromLevel;
  }else if(command.kind==='designate'){
    if(!forty||t.designated[command.id])throw new USRuleError('roster');toLevel=null;
  }else if(command.kind==='outright'){
    if(!MINOR_LEVELS.includes(command.level)||!forty&&!t.designated[command.id])throw new USRuleError('roster');
    if(f.injured)return stop('injured');
    const w=waiver(command.waiverId,'outright');if(!w.resolved||w.resolved.date>command.date)return stop('waiverPending');if(w.resolved.winner)return stop('waiverClaimed');
    const c=consent('outright',command.level,command.consentId),hasChoice=f.majorServiceDays>=3*172||f.previousOutrights>0||f.superTwoLastSeason;
    if((hasChoice||f.majorServiceDays>=5*172)&&!c)return stop('consent');if(c&&c.decision!=='accept')return stop('consentRefused');
    toLevel=command.level;optionExit={id:command.id,date:command.date,kind:'outright'};
  }else if(command.kind==='rule5Return'){
    const n=t.rule5Returns?.[command.noticeId];validateUSRule5SalaryShare(command.salaryShare);
    if(!n||t.rule5Transfers?.[command.noticeId]||n.playerId!==command.id||n.fromClub!==club||usRule5ReturnClearance(n)!=='accepted'||dayOf(n.clubResponse!.at)>command.date||!MINOR_LEVELS.includes(command.level)||!command.financialReceiptId||old.kind!=='major')throw new USRuleError('contract');
    const w=waiver(n.waiverId,'outright');if(!w.resolved||w.resolved.winner!==null||w.resolved.date>command.date)return stop('waiverPending');
    if(f.injured)return stop('injured');
    if((f.majorServiceDays>=3*172||f.previousOutrights>0||f.superTwoLastSeason||old.noTrade)&&n.playerResponse?.decision!=='accept')return stop('consent');
    if(!personnel.rights[n.originalClub]||personnel.rights[n.originalClub]!.length>=175)throw new USRuleError('roster');
    toClub=n.originalClub;toLevel=command.level;optionExit={id:command.id,date:command.date,kind:'outright'};
  }else if(command.kind==='claim'){
    const w=t.waivers[command.waiverId];if(!w||w.playerId!==command.id||w.clubId!==club||!w.resolved||w.resolved.winner!==command.clubId||w.resolved.date>command.date||command.date>w.validThrough||!command.financialReceiptId||!integer(command.claimFeeUSD))throw new USRuleError('contract');
    if(!personnel.rights[command.clubId]||personnel.reserve40[command.clubId]!.length>=40)return stop('roster40');
    if((old.noTrade||f.majorServiceDays>=10*172&&context.year-career.continuousClubSince>=5)&&!command.assignmentConsentReceiptId)return stop('assignmentConsent');
    toClub=command.clubId;toLevel=command.activate?'MLB':null;
  }else{
    if(!command.settlementReceiptId||!integer(command.amountUSD))return stop('releaseSettlement');
    if(command.kind==='release'){
      const w=waiver(command.waiverId,'release');if(!w.resolved||w.resolved.date>command.date)return stop('waiverPending');if(w.resolved.winner)return stop('waiverClaimed');
    }else{
      const c=t.consents[command.consentId];if(!c||c.playerId!==command.id||c.clubId!==club||c.decision!=='electFreeAgency'||dayOf(c.respondedAt)>command.date)throw new USRuleError('contract');
      if(f.majorServiceDays<3*172&&f.previousOutrights===0&&!f.superTwoLastSeason)throw new USRuleError('contract');
    }
    toClub=null;toLevel=null;optionExit={id:command.id,date:command.date,kind:'unconditionalRelease'};
  }
  if(toLevel==='MLB'&&(fromLevel!=='MLB'||toClub!==club)){
    if(f.injured)return stop('injured');
    const cap=Number(command.date.slice(5,7))>=9&&!context.offseason?28:26;
    const extra=command.kind==='recall'&&command.exception==='doubleheader'?1:0;
    if(!toClub||organizations[toClub]!.MLB.length>=cap+extra)return stop('activeLimit');
    const pitcherCap=(cap===28?14:13)+extra,pitchers=organizations[toClub]!.MLB.filter(id=>isPitcher(personnel.players[id]!)&&!context.twoWayQualifiedIds.includes(id)).length;
    if(f.role==='pitcher'&&pitchers>=pitcherCap)return stop('activeLimit');
  }
  const changesPersonnel=['select','designate','outright','claim','rule5Return','release','electFreeAgency'].includes(command.kind);
  const next=changesPersonnel?copyPersonnelForRosterChange(personnel,command.id):personnel,orgs=structuredClone(organizations);remove(orgs,command.id);
  if(toClub&&toLevel)orgs[toClub]![toLevel].push(command.id);
  if(command.kind==='select'){
    const selected=selectedMajorContract(old,career,context.year,command.date);next.contracts[command.id]=selected.contract;next.careers[command.id]=selected.career;next.reserve40[club]!.push(command.id);
  }
  if(command.kind==='designate')t.designated[command.id]={clubId:club,from:command.date,deadline:usDesignationDeadline(command.date),requestId:command.requestId};
  if(['designate','outright','claim','rule5Return','release','electFreeAgency'].includes(command.kind))next.reserve40[club]=next.reserve40[club]!.filter(id=>id!==command.id);
  if(command.kind!=='designate')delete t.designated[command.id];
  if(command.kind==='claim'||command.kind==='rule5Return'){
    next.rights[club]=next.rights[club]!.filter(id=>id!==command.id);next.rights[toClub!]!.push(command.id);if(command.kind==='claim')next.reserve40[toClub!]!.push(command.id);
    next.players[command.id]!.teamId=toClub;next.contracts[command.id]!.clubId=toClub!;next.careers[command.id]!.continuousClubSince=context.year;
  }
  if(command.kind==='rule5Return')(t.rule5Transfers??={})[command.noticeId]={requestId:command.requestId,date:command.date,financialReceiptId:command.financialReceiptId,contract:structuredClone(old),salaryShare:structuredClone(command.salaryShare)};
  if(command.kind==='release'||command.kind==='electFreeAgency'){
    t.releasedObligations.push({id:command.requestId,playerId:command.id,clubId:club,date:command.date,contract:structuredClone(old),settlementReceiptId:command.settlementReceiptId,amountUSD:command.amountUSD});
    next.rights[club]=next.rights[club]!.filter(id=>id!==command.id);delete next.contracts[command.id];next.players[command.id]!.teamId=null;next.players[command.id]!.status='freeAgent';next.players[command.id]!.contract=null;
  }
  delete t.pending[command.requestId];
  t.events.push({requestId:command.requestId,date:command.date,id:command.id,kind:command.kind,fromClub:club,toClub,fromLevel,toLevel,...(exempt&&command.kind==='option'?{preparationException:true as const}:{}),...('consentId' in command&&command.consentId?{consentId:command.consentId}:{}),...('waiverId' in command?{waiverId:command.waiverId}:{}),...('financialReceiptId' in command?{financialReceiptId:command.financialReceiptId}:{})});
  if(!validated?.has(next)){validatePersonnel(next);validated?.add(next)}validateUSRosterTransactionBook(t);return {personnel:next,organizations:orgs,transactions:t,blocked:[],...(optionExit?{optionExit}:{})};
}
