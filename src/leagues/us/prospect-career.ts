/** DP1/WA1 career bridge. Saved preseason evidence, actual registration and award
 * credit are separate; a credited service year never becomes PPI attendance. */
import type {USPersonnel} from './personnel';
import type {USFirstEntryRecord} from './entry-record';
import type {USAnnualContractBook} from './annual-contracts';
import type {USCareerYearRecords} from './annual-career';
import type {USAnnualResults} from './annual-results';
import type {USAnnualAwards} from './awards';
import type {USSeason} from './season';
import type {USCareerTransactions} from './career-transactions';
import {usRookieFactsBeforeYear} from './award-career';
import {createUSProspectRanking,validateUSProspectRanking,type USProspectRanking,type USPPIEligibilityFacts} from './prospect-ranking';
import {serviceTotal,creditedUSServiceDays,missingServiceSeasons} from './service-history';
import {superTwoClass} from './contracts';
import {addCalendarDays,validISODate} from './calendar';
import {USRuleError} from './types';

export interface USPPIBook {
 version:1;observedFrom:number;
 rankings:USProspectRanking[];
 debuts:Record<string,{date:string;clubId:string}>;
 fullSeasons:Record<string,{year:number;clubId:string;actualServiceDays:172}>;
 awards:{year:number;clubId:string;id:string;war:number;otherQualified:string[];basis:'highest-season-WAR'}[];
 closedYears:number[];
}
export const emptyUSPPIBook=(observedFrom:number):USPPIBook=>({version:1,observedFrom,rankings:[],debuts:{},fullSeasons:{},awards:[],closedYears:[]});
/** The generated entry is an amateur entry, not an imported foreign professional
 * or an extended drug-program free agent. Legacy/imported unknowns stay unknown. */
export function prepareUSProspectSeason(input:{seed:string;year:number;openingDate:string;personnel:USPersonnel;entries:Record<string,USFirstEntryRecord>;administration:Record<number,USCareerYearRecords>;book:USPPIBook}):USProspectRanking {
 const {year,personnel,book}=input;if(book.rankings.some(r=>r.year===year)||year<book.observedFrom)throw new USRuleError('calendar');
 const rookie=usRookieFactsBeforeYear(personnel,input.administration,year),facts:Record<string,USPPIEligibilityFacts>={};
 for(const id of Object.values(personnel.rights).flat()){
  const p=personnel.players[id]!,career=personnel.careers[id]!,c=personnel.contracts[id]!,entry=input.entries[id];
  const history=career.service.filter(r=>r.year<year),known=!!entry&&!missingServiceSeasons(history,p.proSince,year).length;
  const terms=[...(c.previousTerms??[]),c],debut=book.debuts[id];
  // A previous observed debut supplies its exact boundary. Bootstrap candidates
  // have zero estimated service (the smallest positive estimate is70), so no
  // pre-debut multi-year FA contract is silently inferred from those estimates.
  const multi=career.ppiPreDebutMultiYearMajor===true||terms.some(t=>t.kind==='major'&&t.salaries.length>1&&(!debut||!t.signedOn||t.signedOn<debut.date));
  facts[id]={rookie:rookie.facts[id]!,priorServiceDays:known?serviceTotal(history).total:null,internationalPoolExempt:known?false:null,extendedFreeAgent:known?false:null,preDebutMultiYearMajorContract:known?multi:null,receiptId:`${input.seed}:prospect-entry:${year}:${id}`};
 }
 return createUSProspectRanking({seed:input.seed,year,publishedOn:addCalendarDays(input.openingDate,-1),openingDate:input.openingDate,players:personnel.players,facts});
}
function sameClubSince(ownership:USCareerTransactions|undefined,id:string,club:string,from:string,through:string):boolean {
 const row=ownership?.players[id];if(!row||from>through||row.firstSignedOn>from||row.through<through)return false;
 const at=row.events.filter(e=>e.date<=from).at(-1);return at?.toClub===club&&!row.events.some(e=>e.date>from&&e.date<=through&&e.toClub!==club);
}
/** Returns copied records so the caller can commit awards and service atomically. */
export function closeUSProspectSeason(input:{season:USSeason;personnel:USPersonnel;annualBook:USAnnualContractBook;book:USPPIBook;ownership?:USCareerTransactions;awards:USAnnualAwards;results:USAnnualResults}):{book:USPPIBook;personnel:USPersonnel} {
 const {season,awards,annualBook}=input,year=season.year,ranking=season.prospectRanking;
 if(!ranking||ranking.year!==year||awards.year!==year||input.results.year!==year||input.book.closedYears.includes(year))throw new USRuleError('calendar');
 validateUSProspectRanking(ranking);const book=structuredClone(input.book),personnel=structuredClone(input.personnel);
 if(book.rankings.some(r=>r.year===year))throw new USRuleError('calendar');book.rankings.push(structuredClone(ranking));
 for(const [id,appearance] of Object.entries({...season.postseason?.firstMajorAppearances,...season.firstMajorAppearances}))book.debuts[id]??=structuredClone(appearance);
 const prior=Object.entries(personnel.careers).map(([id,c])=>{
  const h=c.service.filter(s=>s.year<year);return {id,totalDays:serviceTotal(h).total,lastSeasonDays:h.find(s=>s.year===year-1)?creditedUSServiceDays(h.find(s=>s.year===year-1)!):0};
 }),superTwo=superTwoClass(prior),eligible=new Set(ranking.rows.map(r=>r.id));
 // Test PPI against the actual registration BEFORE adding Attachment53 credit.
 for(const id of eligible){
  const actual=personnel.careers[id]!.service.find(r=>r.year===year),debut=book.debuts[id];
  const club=personnel.players[id]!.teamId;
  const firstService=season.registration.players[id]?.find(r=>['active','majorIL','designated'].includes(r.status))?.from;
  const through=season.postseason?.scores.at(-1)?.date??season.registration.closing;
  if(!book.fullSeasons[id]&&club&&actual?.basis==='recorded'&&actual.days>=172&&debut&&firstService&&sameClubSince(input.ownership,id,club,firstService<debut.date?firstService:debut.date,through))book.fullSeasons[id]={year,clubId:club,actualServiceDays:172};
 }
 const candidates=new Set<string>();
 for(const league of ['A','B'] as const){
  const a=awards.leagues[league];for(const r of [...a.rookie.slice(0,1),...a.mvp.slice(0,3),...a.pitcher.slice(0,3)])candidates.add(r.id);
  // Only the overall first two rookies can receive this credit, never the next
  // two eligible prospects further down the award ranking.
  for(const r of a.rookie.slice(0,2))if(eligible.has(r.id)){
   const row=personnel.careers[r.id]!.service.find(s=>s.year===year);
   if(!row||row.basis!=='recorded')throw new USRuleError('contract');
   row.awardCredit={rule:'CBA-Attachment53',days:172-Math.min(172,row.days),rank:r.rank as 1|2,league};
  }
 }
 const used=new Set(book.awards.map(a=>a.id)),byClub:Record<string,string[]>={};
 for(const id of candidates){
  const full=book.fullSeasons[id],debut=book.debuts[id],p=personnel.players[id],previous=prior.find(r=>r.id===id);
  if(!full||!debut||!p?.teamId||p.teamId!==full.clubId||used.has(id)||!previous||previous.totalDays>=3*172||superTwo.has(id)||annualBook.arbitration[id]?.some(r=>r.year<=year)||!sameClubSince(input.ownership,id,p.teamId,debut.date,season.postseason?.scores.at(-1)?.date??season.registration.closing))continue;
  (byClub[p.teamId]??=[]).push(id);
 }
 const war=Object.fromEntries(input.results.players.filter(p=>p.level==='MLB').map(p=>[p.id,p.war])),order=Object.keys(personnel.players);
 for(const [clubId,ids] of Object.entries(byClub)){
  ids.sort((a,b)=>(war[b]??0)-(war[a]??0)||order.indexOf(a)-order.indexOf(b));
  book.awards.push({year,clubId,id:ids[0]!,war:war[ids[0]!]??0,otherQualified:ids.slice(1),basis:'highest-season-WAR'});
 }
 book.closedYears.push(year);validateUSPPIBook(book);return {book,personnel};
}
export function validateUSPPIBook(b:USPPIBook):void {
 if(!b||b.version!==1||!Number.isSafeInteger(b.observedFrom)||!Array.isArray(b.rankings)||!Array.isArray(b.awards)||!Array.isArray(b.closedYears)||new Set(b.closedYears).size!==b.closedYears.length||b.closedYears.some(y=>!Number.isSafeInteger(y)||y<b.observedFrom)||new Set(b.rankings.map(r=>r.year)).size!==b.rankings.length||b.rankings.length!==b.closedYears.length)throw new USRuleError('contract');
 for(const r of b.rankings){validateUSProspectRanking(r);if(!b.closedYears.includes(r.year))throw new USRuleError('calendar')}
 for(const [id,d] of Object.entries(b.debuts))if(!id||!d.clubId||!validISODate(d.date))throw new USRuleError('contract');
 for(const [id,f] of Object.entries(b.fullSeasons))if(!b.debuts[id]||f.actualServiceDays!==172||!f.clubId||!b.closedYears.includes(f.year))throw new USRuleError('contract');
 if(new Set(b.awards.map(a=>a.id)).size!==b.awards.length||new Set(b.awards.map(a=>`${a.year}:${a.clubId}`)).size!==b.awards.length)throw new USRuleError('contract');
 for(const a of b.awards)if(!b.fullSeasons[a.id]||!b.closedYears.includes(a.year)||a.basis!=='highest-season-WAR'||!Number.isFinite(a.war)||a.otherQualified.includes(a.id)||new Set(a.otherQualified).size!==a.otherQualified.length)throw new USRuleError('contract');
}
