import {expect,it} from 'vitest';
import {usRegularFixture} from './fixtures/us-game';
import {usSeasonView} from '../src/leagues/us/state';
import {emptyUSPPIBook,closeUSProspectSeason,validateUSPPIBook} from '../src/leagues/us/prospect-career';
import {createUSProspectRanking,type USPPIEligibilityFacts} from '../src/leagues/us/prospect-ranking';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {serviceTotal} from '../src/leagues/us/service-history';
import type {USAnnualAwards} from '../src/leagues/us/awards';
import type {USAnnualResults} from '../src/leagues/us/annual-results';
import type {USCareerTransactions} from '../src/leagues/us/career-transactions';

function fixture(){
 const s=usRegularFixture(),season=usSeasonView(s),club=s.userClub,ids=s.personnel.rights[club]!.slice(0,3);
 const f:USPPIEligibilityFacts={rookie:{atBats:0,pitchingOuts:0,activeDays:0},priorServiceDays:0,internationalPoolExempt:false,extendedFreeAgent:false,preDebutMultiYearMajorContract:false,receiptId:'generated-amateur'};
 season.prospectRanking=createUSProspectRanking({seed:s.seed,year:2026,publishedOn:'2026-03-25',openingDate:'2026-03-26',players:s.personnel.players,facts:Object.fromEntries(ids.map(id=>[id,f]))});
 season.registration.closing='2026-09-27';season.firstMajorAppearances={};
 const ownership:USCareerTransactions={version:1,players:{}};
 for(const id of ids){
  s.personnel.careers[id]!.service=[{year:2025,days:0,basis:'recorded'},{year:2026,days:172,basis:'recorded'}];
  season.firstMajorAppearances[id]={date:'2026-03-26',clubId:club};
  season.registration.players[id]=[{from:'2026-03-26',through:'2026-09-27',status:'active'}];
  ownership.players[id]={firstSignedOn:'2025-07-15',through:'2026-10-28',qualifyingOffers:[],events:[{id:`first:${id}`,date:'2025-07-15',fromClub:null,toClub:club,kind:'firstContract',basis:'generated-contract-transaction'}]};
 }
 const rows=ids.map((id,i)=>({id,clubId:club,rank:i+1,score:8-i}));
 const awards:USAnnualAwards={version:1,policy:'WA1',year:2026,leagues:{A:{mvp:rows,rookie:rows,pitcher:[],titles:[],unresolvedRookies:[]},B:{mvp:[],rookie:[],pitcher:[],titles:[],unresolvedRookies:[]}}};
 const results:USAnnualResults={year:2026,players:ids.map((id,i)=>({id,teamId:club,level:'MLB',year:2026,age:22,days:172,war:i===1?10:5,bat:null,pit:null}))};
 return {season,personnel:s.personnel,annualBook:emptyUSAnnualContractBook(),book:emptyUSPPIBook(2026),ownership,awards,results,ids};
}
it('awards one club pick to the highest season WAR and retains other qualified players',()=>{
 const f=fixture(),out=closeUSProspectSeason(f);
 expect(out.book.awards).toHaveLength(1);expect(out.book.awards[0]).toMatchObject({id:f.ids[1],war:10});
 expect(new Set(out.book.awards[0]!.otherQualified)).toEqual(new Set([f.ids[0],f.ids[2]]));
 expect(Object.keys(out.book.fullSeasons)).toHaveLength(3);validateUSPPIBook(JSON.parse(JSON.stringify(out.book)));
 expect(()=>closeUSProspectSeason({...f,book:out.book})).toThrow();expect(f.book.closedYears).toEqual([]);
});
it('keeps award service separate from actual172-day PPI service and limits credit to the top two rookies',()=>{
 const f=fixture();for(const id of f.ids)f.personnel.careers[id]!.service[1]!.days=50;
 const out=closeUSProspectSeason(f);
 expect(out.book.awards).toEqual([]);expect(out.book.fullSeasons).toEqual({});
 const history=out.personnel.careers[f.ids[0]!]!.service;
 expect(history[1]).toMatchObject({days:50,awardCredit:{days:122,rank:1}});expect(serviceTotal(history).total).toBe(172);
 expect(out.personnel.careers[f.ids[1]!]!.service[1]!.awardCredit?.rank).toBe(2);
 expect(out.personnel.careers[f.ids[2]!]!.service[1]!.awardCredit).toBeUndefined();
});
it('does not transfer PPI rights to a club acquiring a player after his debut',()=>{
 const f=fixture();for(const id of f.ids)f.book.debuts[id]={date:'2025-09-20',clubId:'former'};
 for(const id of f.ids){const r=f.ownership.players[id]!;r.events[0]!.toClub='former';r.events.push({id:`move:${id}`,date:'2026-01-20',fromClub:'former',toClub:f.personnel.players[id]!.teamId,kind:'ownershipChange',basis:'generated-contract-transaction'});}
 expect(closeUSProspectSeason(f).book.awards).toEqual([]);
});
