/** Open actual interactive markets only after dated recruitment and QO choices. */
import type {USGameState} from './state';
import {moveUSWinterClockBefore,reviewedUSWinterBudgets} from './live-winter';
import {expireUSQOWindows,usQOCompensationClearance} from './qualifying-offers';
import {usQOMarketReservations} from './qo-market';
import {openUSOffseasonMarket,openUSOffseasonMinorMarket} from './offseason-session';
import {applyUSAnnualContractDecisions} from './annual-contracts';
import {projectUSLiveMinorBudget} from './live-budget-planning';
import {recordUSCareerOwnership,recordUSCareerQualifyingOffers} from './career-transactions';
import {USRuleError} from './types';
import {US_LEVELS} from './player-supply';
type Winter=Extract<USGameState,{phase:'offseason'}>;
export function openUSLiveMarkets(source:Winter):Winter {
 if(!source.winter||source.offseason.stage!=='contracts')throw new USRuleError('contract');
 const s=moveUSWinterClockBefore(source,source.winter.calendar.marketOpens),w=s.winter!,b=s.records.budget!;
 w.qo=expireUSQOWindows(w.qo,s.date);w.budgets=reviewedUSWinterBudgets(s);
 for(const d of Object.values(s.offseason.decisions))if(d.action==='renew')d.contract.signedOn=s.date;
 const carryover=Object.fromEntries(Object.entries(b.carryover).filter(([id])=>s.personnel.players[id]?.status==='freeAgent'));
 const preview=applyUSAnnualContractDecisions(s.personnel,s.records.annualBook,s.year,Object.values(s.offseason.decisions),s.offseason.earlyReleased);
 const kind=(id:string)=>(s.personnel.contracts[id]??s.offseason.earlyReleased?.[id])!.kind;
 const majorIds=[...preview.freeAgents.filter(id=>kind(id)==='major'),...Object.keys(carryover).filter(id=>carryover[id]!.kind==='major')];
 const minorIds=[...preview.freeAgents.filter(id=>kind(id)==='minor'),...Object.keys(carryover).filter(id=>carryover[id]!.kind==='minor')];
 const projection=projectUSLiveMinorBudget(s,preview.personnel,minorIds);
 const compensation=Object.fromEntries(majorIds.map(id=>[id,Object.fromEntries(s.clubs.map(c=>[c.id,w.qo.players[id]?usQOCompensationClearance(w.qo,id,c.id,s.date):{status:'clear' as const}]))]));
 const opened=openUSOffseasonMarket(s.personnel,s.records.annualBook,s.offseason,{seed:s.seed,openingDate:w.calendar.marketOpens,userClubId:s.userClub,organizationLimit:175,deferRosterTransactions:true,budgets:w.budgets,compensation,carryoverFreeAgents:carryover,qualifyingOfferReservations:usQOMarketReservations(w.qo)});
 opened.session=openUSOffseasonMinorMarket(opened.personnel,opened.book,opened.session,{targetLevels:projection.targetLevels,calendars:projection.calendars,budgets:Object.fromEntries(s.clubs.map(c=>[c.id,{annualLimitUSD:15000000,cashUSD:w.budgets[c.id]!.cashUSD,committedPayroll:projection.committedPayroll[c.id]!}]))});
 s.personnel=opened.personnel;s.records.annualBook=opened.book;s.offseason=opened.session;
 for(const [club,org] of Object.entries(w.organizations))for(const level of US_LEVELS)org[level]=org[level].filter(id=>s.personnel.rights[club]!.includes(id));
 if(w.foundingTraining)for(const [club,ids] of Object.entries(w.foundingTraining.rosters))w.foundingTraining.rosters[club]=ids.filter(id=>s.personnel.rights[club]!.includes(id));
 b.ownership=recordUSCareerOwnership(b.ownership,s.personnel,s.records.entries,s.date);b.ownership=recordUSCareerQualifyingOffers(b.ownership,w.qo);
 w.events.push({date:s.date,kind:'marketOpening'});return s;
}
