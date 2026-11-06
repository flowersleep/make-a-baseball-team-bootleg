import {beforeAll,expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import type {Player} from '../src/model/types';
import {quoteUSFAPlayer} from '../src/leagues/us/fa-valuation';
import {rng} from '../src/draftroom';
import {FA} from '../src/league/tuning';
import {traitsOf} from '../src/league/traits';
import {createUSQOSession,chooseUSQO,chooseUSCPUQualifyingOffers,answerUSQualifyingOffer,recordUSQOSigning,usQOEligibility,usQOCompensationClearance,US_QO_AMOUNT_2026,type USQOEligibilityFacts} from '../src/leagues/us/qualifying-offers';
let player:Player;
beforeAll(()=>{player=developmentClass('qo-original-player',2020,0)[0]!;player.birthday='1996-01-01';player.scouting.current=65;});
const facts:USQOEligibilityFacts={sixYearFreeAgent:true,priorOffer:'never',seasonOpening:'2026-03-26',seasonClosing:'2026-09-27',ownedFrom:'2025-11-09',ownershipThrough:'2026-10-28',receiptId:'complete-ownership-ledger'};
function session(f=facts){return createUSQOSession({seed:'qo',completedYear:2026,opens:'2026-10-29',offerDeadline:'2026-11-02',responseDeadline:'2026-11-17',nextDraftDate:'2027-07-11',players:[{player,clubId:'old',facts:f}]})}
const budget={payrollLimitUSD:125_000_000,committedUSD:60_000_000,minimumRosterReservationUSD:10_000_000};
it('reuses the exact original quote and preserves its next CPU random draw',()=>{
 const quote=quoteUSFAPlayer('qo',2027,player),r=rng(`qo|us-fa-talk|2027|${player.id}`),lerp=([a,b]:readonly[number,number],t:number)=>a+(b-a)*t;
 const expectedAsk=quote.price.annualUSD*quote.price.years*lerp(FA.greed,r());
 const expectedLoyalty=lerp(FA.loyalty,(r()+traitsOf(player).loyalty/100)/2),expectedPatience=Math.round(lerp(FA.patience,r()));
 expect(quote.ask).toBe(expectedAsk);expect(quote.loyalty).toBe(expectedLoyalty);expect(quote.patience).toBe(expectedPatience);expect(quote.random()).toBe(r());
});
it('does not turn unknown QO history or midseason ownership into a cleared player',()=>{
 expect(usQOEligibility({...facts,priorOffer:'unknown'})).toBe('unknown');expect(usQOEligibility({...facts,ownedFrom:'2026-05-01'})).toBe('interruptedOwnership');expect(usQOEligibility({...facts,priorOffer:'received'})).toBe('previousOffer');
 const unknown=session({...facts,priorOffer:'unknown'});expect(usQOCompensationClearance(unknown,player.id,'new','2026-11-03').status).toBe('pending');
 expect(()=>chooseUSCPUQualifyingOffers(unknown,'old','2026-11-02',budget)).toThrow();
});
it('reserves an affordable QO, retains its original response across save/load, and records both draft consequences once',()=>{
 const source=session(),offered=chooseUSCPUQualifyingOffers(source,'old','2026-11-02',budget);
 expect(offered.players[player.id]!.decision?.kind).toBe('offer');expect(source.players[player.id]!.decision).toBeUndefined();
 expect(()=>chooseUSQO(source,player.id,'offer','2026-11-02','user',{...budget,committedUSD:120_000_000})).toThrow();
 const a=answerUSQualifyingOffer(offered,player.id,'2026-11-17'),b=answerUSQualifyingOffer(JSON.parse(JSON.stringify(offered)),player.id,'2026-11-17');expect(a).toEqual(b);expect(a.players[player.id]!.response?.kind).toBe('decline');
 const signed=recordUSQOSigning(a,{id:'signed-p',playerId:player.id,date:'2026-12-01',toClub:'new',kind:'major',guaranteeUSD:69_000_000,formerClassification:{payee:true,cbtPayor:false},signingClassification:{payee:false,cbtPayor:false}});
 expect(signed.signings[0]!.compensation).toEqual({draftYear:2027,awardBand:'afterRound1',penalty:{selectionRanks:[2],internationalUSD:500_000}});
 expect(usQOCompensationClearance(signed,player.id,'new','2026-12-01')).toEqual({status:'resolved',receiptId:'signed-p'});
 expect(()=>recordUSQOSigning(signed,{...signed.signings[0]!,formerClassification:{payee:true,cbtPayor:false},signingClassification:{payee:false,cbtPayor:false}})).toThrow();
});
it('accepts a user-offered higher one-year value and does not attach compensation to a bona fide minor contract',()=>{
 const weak=structuredClone(player);weak.scouting.current=40;weak.birthday='1988-01-01';
 const source=createUSQOSession({seed:'qo',completedYear:2026,opens:'2026-10-29',offerDeadline:'2026-11-02',responseDeadline:'2026-11-17',nextDraftDate:'2027-07-11',players:[{player:weak,clubId:'old',facts}]});
 const offered=chooseUSQO(source,weak.id,'offer','2026-11-02','user',budget),accepted=answerUSQualifyingOffer(offered,weak.id,'2026-11-17');expect(accepted.amountUSD).toBe(US_QO_AMOUNT_2026);expect(accepted.players[weak.id]!.response?.kind).toBe('accept');
 const other=chooseUSQO(session(),player.id,'offer','2026-11-02','user',budget);
 const minor=recordUSQOSigning(other,{id:'minor-p',playerId:player.id,date:'2026-11-03',toClub:'new',kind:'minor',guaranteeUSD:500_000,formerClassification:{payee:true,cbtPayor:false},signingClassification:{payee:false,cbtPayor:false}});
 expect(minor.signings[0]!.compensation).toBeNull();
});
