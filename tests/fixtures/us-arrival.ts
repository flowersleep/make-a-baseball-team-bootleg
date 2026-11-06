/** Deliberately small transaction fixture, never a production initializer. */
import {historicalDevelopmentAdditions,assignHistoricalOrganization} from '../../src/leagues/us/historical-supply';
import {createUSIdentity,applyUSIdentity} from '../../src/leagues/us/identity';
import type {USPersonnel} from '../../src/leagues/us/personnel';
import type {USMarketContext} from '../../src/leagues/us/market-context';
import {emptyUSRosterTransactionBook} from '../../src/leagues/us/roster-transactions';
import {registrationLedger} from '../../src/leagues/us/service-ledger';
import {isPitcher} from '../../src/league/players';
import type {USAnnualFreeAgentSigning} from '../../src/leagues/us/annual-contracts';
import {createT0MinorPayrollCalendar,type T0MinorSeasonDates} from '../../src/leagues/us/minor-payroll-calendar';
import {MINOR_LEVELS,type MinorLevel} from '../../src/leagues/us/types';
export function usArrivalFixture(){
 const seed='atomic-arrival',club='club',year=2027,rows=historicalDevelopmentAdditions(seed,year,club,[]).map(r=>r.player),org=assignHistoricalOrganization(rows),p:USPersonnel={players:{},identities:{},careers:{},contracts:{},rights:{[club]:rows.map(p=>p.id)},reserve40:{[club]:[]}};
 for(const row of rows){const identity=createUSIdentity(seed,row.id);applyUSIdentity(row,identity);row.teamId=club;row.status='active';row.contract=null;p.players[row.id]=row;p.identities[row.id]=identity;p.careers[row.id]={signedAge:18,professionalSeasons:[2026],professionalExperienceSeasons:[2026],majorContractStartYears:[2026],service:[],hasMajorExperience:false,continuousClubSince:2026};p.contracts[row.id]={clubId:club,kind:'minor',signedYear:2027,signedOn:'2027-01-15',salaries:[{year:2027,majorUSD:780000,minorWeeklyUSD:1000,minorAnnualUSD:127100}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false,majorSalaryGuaranteed:false};}
 p.reserve40[club]=[...org.MLB,...org.AAA.filter(id=>isPitcher(p.players[id]!)).slice(0,7),...org.AAA.filter(id=>!isPitcher(p.players[id]!)).slice(0,7)];
 for(const id of p.reserve40[club]!)p.contracts[id]!.kind='major';
 const id=org.MLB[0]!,contract={...p.contracts[id]!,signedOn:'2027-05-01',majorSalaryGuaranteed:true},signing:USAnnualFreeAgentSigning={id,contract};
 p.rights[club]=p.rights[club]!.filter(i=>i!==id);p.reserve40[club]=p.reserve40[club]!.filter(i=>i!==id);org.MLB=org.MLB.filter(i=>i!==id);delete p.contracts[id];p.players[id]!.status='freeAgent';p.players[id]!.teamId=null;
 const transactions=emptyUSRosterTransactionBook();
 for(const pid of p.reserve40[club]!.filter(i=>org.AAA.includes(i)))transactions.events.push({requestId:`spring:${pid}`,date:'2027-03-25',kind:'option',id:pid,fromClub:club,toClub:club,fromLevel:'MLB',toLevel:'AAA'});
 const registration=registrationLedger('2027-03-26','2027-09-27');registration.through='2027-04-30';
 const season={organizations:{[club]:org},rosterTransactions:transactions,registration,twoWayQualified:[]};
 const s={seed,year:2026,date:'2027-05-01',phase:'offseason',userClub:club,clubs:[{id:club}],personnel:p,setup:{entry:'immediate',foundingYear:2026,expansion:[{id:'other'},{id:'other2'}]},records:{administration:{},administrativeDecisions:[],expansionCompleted:{},annualBook:{arbitration:{}},rule5History:[]},closingSeason:season,winter:{organizations:season.organizations,transactions,payroll:{through:'2027-04-30'}},playing:{year,phase:'regular',records:{rule5History:[]},season},offseason:{market:{year},minorMarket:{calendars:{}}}} as unknown as USMarketContext;
 const calendar=createT0MinorPayrollCalendar(year,'2027-03-26',Object.fromEntries(MINOR_LEVELS.map(l=>[l,{opening:`2027-${l==='Rookie'?'06':'04'}-01`,lastGame:`2027-${l==='Rookie'?'08-31':'09-20'}`}])) as Record<MinorLevel,T0MinorSeasonDates>);
 s.offseason.minorMarket!.calendars={[club]:{[year]:calendar}};
 return {s,signing,org};
}
