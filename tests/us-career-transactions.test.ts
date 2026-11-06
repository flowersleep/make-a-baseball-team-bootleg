import {expect,it} from 'vitest';
import {emptyUSCareerTransactions,recordUSCareerOwnership,recordUSCareerQualifyingOffers,usQOFactsFromCareer,usKnownUnattachedYears} from '../src/leagues/us/career-transactions';
import {usPersonnelFixture} from './fixtures/us-game';
import {createUSQOSession,chooseUSQO} from '../src/leagues/us/qualifying-offers';
import {prepareHistoricalUSEntrant} from '../src/leagues/us/entry-record';
it('uses dated first-contract and ownership evidence, preserves prior tenders, and leaves legacy history unknown',()=>{
 const {personnel}=usPersonnelFixture(),club=Object.keys(personnel.rights)[0]!,id=personnel.rights[club]![0]!,player=personnel.players[id]!;
 // The fixture lacks source entry metadata after N1. Supply an explicit known
 // pathway for this generated-first-contract test, not for production migration.
 const raw=structuredClone(player);raw.origin.entryCategory='college-graduate';raw.status='amateur';raw.teamId=null;
 const entry=prepareHistoricalUSEntrant('ownership',raw,2020).entry;
 const entries={[id]:entry},known=recordUSCareerOwnership(emptyUSCareerTransactions(),personnel,entries,'2026-11-02',[id]);
 const input={clubId:club,sixYearFreeAgent:true,seasonOpening:'2026-03-26',seasonClosing:'2026-09-27',through:'2026-11-02'};
 expect(usQOFactsFromCareer(undefined,id,input).priorOffer).toBe('unknown');expect(usQOFactsFromCareer(known,id,input).priorOffer).toBe('never');
 let q=createUSQOSession({seed:'owner-qo',completedYear:2026,opens:'2026-10-29',offerDeadline:'2026-11-02',responseDeadline:'2026-11-18',nextDraftDate:'2027-07-11',players:[{player,clubId:club,facts:usQOFactsFromCareer(known,id,input)}]});
 q=chooseUSQO(q,id,'offer','2026-11-02','user',{payrollLimitUSD:125000000,committedUSD:0,minimumRosterReservationUSD:0});
 const tendered=recordUSCareerQualifyingOffers(known,q),next=recordUSCareerOwnership(tendered,personnel,entries,'2027-11-02');
 expect(usQOFactsFromCareer(tendered,id,input).priorOffer).toBe('received');
 expect(usQOFactsFromCareer(next,id,{...input,through:'2027-11-02',seasonOpening:'2027-03-26',seasonClosing:'2027-09-27'}).priorOffer).toBe('received');
 const changed=structuredClone(personnel);changed.players[id]!.teamId='new-owner';changed.contracts[id]!.clubId='new-owner';changed.rights[club]=changed.rights[club]!.filter(p=>p!==id);changed.reserve40[club]=changed.reserve40[club]!.filter(p=>p!==id);changed.rights['new-owner']=[id];changed.reserve40['new-owner']=[id];
 const moved=recordUSCareerOwnership(next,changed,entries,'2027-11-03');expect(moved.players[id]!.events.at(-1)).toMatchObject({date:'2027-11-03',fromClub:club,toClub:'new-owner'});
 expect(usQOFactsFromCareer(moved,id,{...input,clubId:'new-owner',through:'2027-11-03'}).ownedFrom).toBe('2027-11-03');
 expect(()=>recordUSCareerOwnership(known,personnel,entries,'2026-11-01')).toThrow();expect(()=>recordUSCareerOwnership(known,personnel,entries,'2026-11-02',[id])).toThrow();
});
it('accepts a missing prior salary only with whole-year unattached evidence',()=>{
 const book={version:1 as const,players:{p:{firstSignedOn:'2020-01-15',through:'2024-11-08',qualifyingOffers:[],events:[{id:'first',date:'2020-01-15',fromClub:null,toClub:'a',kind:'firstContract' as const,basis:'generated-contract-transaction' as const},{id:'released',date:'2021-11-09',fromClub:'a',toClub:null,kind:'ownershipChange' as const,basis:'generated-contract-transaction' as const},{id:'signed',date:'2023-12-31',fromClub:null,toClub:'b',kind:'ownershipChange' as const,basis:'generated-contract-transaction' as const}]}}};
 expect(usKnownUnattachedYears(book,'p',[2020,2021,2022,2023,2024])).toEqual([2022]);
 expect(usKnownUnattachedYears(book,'missing',[2022])).toEqual([]);
});
