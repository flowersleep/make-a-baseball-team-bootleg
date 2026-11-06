import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {createUSRule5Session,beginUSRule5Selection,validateUSRule5Session} from '../src/leagues/us/rule5-session';
import {pickUSLiveRule5,usLiveRule5PickProblem} from '../src/leagues/us/live-rule5-selection';
import {createUSCashLedger,usCashBalance} from '../src/leagues/us/cash-ledger';
import {emptyUSCareerTransactions,recordUSPlayerOwnershipInPlace} from '../src/leagues/us/career-transactions';
import {usSavedRule5Restriction} from '../src/leagues/us/rule5-restrictions';
import type {USGameState} from '../src/leagues/us/state';
type Winter=Extract<USGameState,{phase:'offseason'}>;
function fixture(){
 const p=developmentClass('rule5-transfer',2022,0)[0]!,id=p.id,identity=createUSIdentity('rule5-transfer',id);applyUSIdentity(p,identity);p.teamId='source';p.status='active';p.contract=null;
 const r=createUSRule5Session(2026,['receiver','source'],{source:{major:[],minor:[]},receiver:{major:[],minor:[]}},[{id,clubId:'source',eligible:true,reason:'meetings'}]);r.filed=['source','receiver'];beginUSRule5Selection(r);
 const org=()=>({MLB:[],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]});
 // Deliberately small transaction fixture: annual history/UI validation has its
 // separate native-save audit. These fields are the transaction's real inputs.
 const s={year:2026,date:r.date,phase:'offseason',setup:{calendars:{MLB:{closing:'2027-09-27'}}},personnel:{players:{[id]:p},identities:{[id]:identity},careers:{[id]:{signedAge:19,professionalSeasons:[],majorContractStartYears:[],service:[],hasMajorExperience:false,continuousClubSince:2022}},contracts:{[id]:{clubId:'source',kind:'minor',signedYear:2022,signedOn:'2022-07-15',majorSalaryGuaranteed:false,salaries:[{year:2027,majorUSD:780000,minorWeeklyUSD:1250}],signingBonusUSD:0,noTrade:false,waivedExpansionProtection:false}},rights:{source:[id],receiver:[]},reserve40:{source:[],receiver:[]}},winter:{rule5:r,organizations:{source:{...org(),AAA:[id]},receiver:org()}},records:{entries:{[id]:{firstSignedOn:'2022-07-15'}},administration:{},budget:{cash:createUSCashLedger(Object.fromEntries(['source','receiver'].map(club=>[club,{date:'2026-01-01',usd:1000000,receiptId:club,basis:'approvedInitialCapital'}]))),ownership:emptyUSCareerTransactions()}},closingSeason:{twoWayQualified:[]},placements:{[id]:'AAA'},offseason:{}} as unknown as Winter;
 s.records.annualBook={minorTerms:{[id]:{}}} as typeof s.records.annualBook;
 recordUSPlayerOwnershipInPlace(s.records.budget!.ownership,s.personnel,s.records.entries,id,s.date,true);return {s,id};
}
it('transfers the actual contract,100k cash and ownership while preserving every ability',()=>{
 const {s,id}=fixture(),abilities=structuredClone(s.personnel.players[id]!.hidden),originalContract=structuredClone(s.personnel.contracts[id]);
 expect(usLiveRule5PickProblem(s,'receiver',id)).toBeNull();pickUSLiveRule5(s,'receiver',id);
 expect(s.personnel.rights).toEqual({source:[],receiver:[id]});expect(s.personnel.reserve40.receiver).toEqual([id]);
 expect(s.personnel.contracts[id]).toMatchObject({kind:'major',clubId:'receiver',signedYear:2027,signedOn:'2026-12-09',majorSalaryGuaranteed:false});
 expect(s.personnel.contracts[id]!.previousTerms?.[0]?.kind).toBe('minor');expect(s.personnel.players[id]!.hidden).toEqual(abilities);
 expect(s.winter!.rule5!.picks[0]!.contractAtSelection).toEqual(originalContract);validateUSRule5Session(JSON.parse(JSON.stringify(s.winter!.rule5)));
 expect(usCashBalance(s.records.budget!.cash,'source')).toBe(1100000);expect(usCashBalance(s.records.budget!.cash,'receiver')).toBe(900000);
 expect(s.records.budget!.ownership.players[id]!.events.at(-1)).toMatchObject({fromClub:'source',toClub:'receiver',date:s.date});
 expect(s.records.annualBook.minorTerms[id]).toBeUndefined();
 expect(usSavedRule5Restriction(s,id,s.date)).toBe(true);
 const before=JSON.stringify(s);expect(()=>pickUSLiveRule5(s,'receiver',id)).toThrow();expect(JSON.stringify(s)).toBe(before);
});
it('rejects unavailable fee money before consuming a turn or changing ownership',()=>{
 const {s,id}=fixture();s.records.budget!.cash.opening.receiver!.usd=99999;const before=JSON.stringify(s);
 expect(usLiveRule5PickProblem(s,'receiver',id)).toBe('cash');expect(()=>pickUSLiveRule5(s,'receiver',id)).toThrow();expect(JSON.stringify(s)).toBe(before);
});
