/** Synthetic September role-shortage fixture, never shipped league data. */
import {usPlayingMarketFixture} from './us-playing-market';
import {isPitcher} from '../../src/league/players';
import {createUSCashLedger} from '../../src/leagues/us/cash-ledger';
import {emptyUSCareerTransactions,recordUSPlayerOwnershipInPlace} from '../../src/leagues/us/career-transactions';
import {emptyUSAnnualContractBook} from '../../src/leagues/us/annual-contracts';
import {US_LEVELS} from '../../src/leagues/us/player-supply';
export function usSeptemberFixture(){
 const {s,signing}=usPlayingMarketFixture(),club=s.userClub,p=s.personnel,org=s.season.organizations[club]!;
 p.contracts[signing.id]=structuredClone(signing.contract);p.players[signing.id]!.teamId=club;p.players[signing.id]!.status='active';p.rights[club]!.push(signing.id);org.MLB.push(signing.id);
 const active=new Set(org.MLB),inactive=p.rights[club]!.filter(id=>!active.has(id)&&isPitcher(p.players[id]!)).slice(0,13);
 p.reserve40[club]=[...active,...inactive];
 for(const id of p.rights[club]!)p.contracts[id]!.kind=p.reserve40[club]!.includes(id)?'major':'minor';
 s.date='2027-09-01';s.season.liveAdministration!.through='2027-08-31';s.season.liveAdministration!.payroll.through='2027-08-31';s.season.registration.through='2027-08-31';
 for(const id of p.rights[club]!)s.season.registration.players[id]=[{from:'2027-03-26',through:'2027-08-31',status:active.has(id)?'active':inactive.includes(id)?'optioned':'minor'}];
 const b=s.records!.budget!;b.cash=createUSCashLedger({[club]:{date:'2027-01-01',usd:70000000,receiptId:'fixture-capital',basis:'approvedInitialCapital'}});b.ownership=emptyUSCareerTransactions();b.carryover={};
 s.records!.entries={};s.records!.annualBook=emptyUSAnnualContractBook();
 for(const id of p.rights[club]!){s.records!.entries[id]={firstSignedOn:'2027-01-15'} as never;recordUSPlayerOwnershipInPlace(b.ownership,p,s.records!.entries,id,'2027-08-31',true);}
 const candidates=US_LEVELS.filter(l=>l!=='MLB').flatMap(l=>org[l]).filter(id=>!p.reserve40[club]!.includes(id)&&!isPitcher(p.players[id]!));
 return {s,candidates};
}
