/** Synthetic receiving-roster fixture, not an initialized career or valid save. */
import {usArrivalFixture} from './us-arrival';
import {requestUSRosterWaivers} from '../../src/leagues/us/roster-transactions';
import {createUSCashLedger} from '../../src/leagues/us/cash-ledger';
export function usWaiverFixture(){
 const {s,signing}=usArrivalFixture(),id=signing.id,p=s.personnel,w=s.winter!;
 s.clubs.push({...s.clubs[0]!,id:'former'});p.rights.former=[id];p.reserve40.former=[id];p.contracts[id]={...signing.contract,clubId:'former',signedOn:'2027-01-15'};p.players[id]!.teamId='former';p.players[id]!.status='active';
 w.organizations.former={MLB:[id],AAA:[],AA:[],'High-A':[],A:[],Rookie:[]};
 w.transactions=requestUSRosterWaivers(p,w.transactions,{id:'claim-test',playerId:id,clubId:'former',kind:'outright',requestedAt:'2027-04-29T12:00:00Z',claimsCloseAt:'2027-05-01T12:00:00Z',validThrough:'2027-05-08',noticeReceiptId:'notice',priority:['club'],priorityReceiptId:'priority'});
 w.rosterJobs={claim:{id:'claim',incomingId:id,outgoingId:id,clubId:'former',level:'AAA',waiverId:'claim-test',stage:'waivers',acceptedOn:'2027-04-29'}};
 s.records.budget={cash:createUSCashLedger(Object.fromEntries(['club','former'].map(c=>[c,{date:'2027-01-01',usd:1000000,receiptId:'fixture',basis:'approvedInitialCapital'}])))} as NonNullable<typeof s.records.budget>;
 return {s,id};
}
