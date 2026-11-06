import {expect,it} from 'vitest';
import {developmentClass} from '../src/leagues/us/player-supply';
import {createUSIdentity,applyUSIdentity} from '../src/leagues/us/identity';
import {emptyUSAnnualContractBook} from '../src/leagues/us/annual-contracts';
import {openUSFreeAgency,validateUSFAMarket} from '../src/leagues/us/free-agency';
import {emptyUSRosterTransactionBook} from '../src/leagues/us/roster-transactions';
import {admitUSWinterReleasedPlayers} from '../src/leagues/us/live-market-entrants';
import type {USPersonnel} from '../src/leagues/us/personnel';
import type {USGameState} from '../src/leagues/us/state';
it('opens a new released-player episode once, retaining earlier signed bids after save/load',()=>{
 const p=developmentClass('released-market',2020,0)[0]!,id=p.id,identity=createUSIdentity('released-market',id);applyUSIdentity(p,identity);p.status='freeAgent';p.teamId=null;p.contract=null;
 const personnel:USPersonnel={players:{[id]:p},identities:{[id]:identity},careers:{[id]:{signedAge:20,professionalSeasons:[],majorContractStartYears:[],service:[],hasMajorExperience:false,continuousClubSince:2020}},contracts:{},rights:{user:[],former:[]},reserve40:{user:[],former:[]}},book=emptyUSAnnualContractBook(),former={clubId:'former',continuousClubSince:2020};
 const m=openUSFreeAgency(personnel,book,{seed:'released-market',year:2027,userClubId:'user',openingDate:'2026-11-06',formerClubs:{[id]:former},freeAgentContractKinds:{[id]:'major'},budgets:Object.fromEntries(['user','former'].map(c=>[c,{cashUSD:10000000,payrollLimitUSD:125000000,committedPayroll:{}}])),compensation:{[id]:{user:{status:'clear'},former:{status:'clear'}}}});
 m.round=4;m.talks[id]!.signed={clubId:'former',date:'2026-11-12',round:2,offer:m.talks[id]!.price};const signed=structuredClone(m.talks[id]);
 const transactions=emptyUSRosterTransactionBook();transactions.releasedObligations=[{id:'earlier',playerId:id,clubId:'former',date:'2026-11-10',contract:{} as never,settlementReceiptId:'earlier',amountUSD:0},{id:'release',playerId:id,clubId:'former',date:'2026-11-18',contract:{} as never,settlementReceiptId:'receipt',amountUSD:0}];
 const s={seed:'released-market',year:2026,date:'2026-11-18',userClub:'user',clubs:[{id:'user'},{id:'former'}],personnel,records:{annualBook:book,budget:{carryover:{[id]:{kind:'major',formerClub:former}}}},offseason:{market:m,minorMarket:{closed:false},formerClubs:{[id]:former}},winter:{transactions}} as unknown as Extract<USGameState,{phase:'offseason'}>;
 admitUSWinterReleasedPlayers(s);expect(m.talks[id]!.signed).toBeUndefined();expect(m.talks[id]!.postContractRelease).toBe('release');expect(s.winter!.marketEntries).toHaveLength(1);expect(s.winter!.marketEntries![0]!.previousTalk).toEqual(signed);expect(Object.values(m.talks[id]!.interest).every(i=>i.enter>=4)).toBe(true);validateUSFAMarket(m);
 const loaded=JSON.parse(JSON.stringify(s)),before=JSON.stringify(loaded);admitUSWinterReleasedPlayers(loaded);expect(JSON.stringify(loaded)).toBe(before);
});
