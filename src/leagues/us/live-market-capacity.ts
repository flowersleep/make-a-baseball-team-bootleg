/** RC1 is an actual release transaction with a saved contract and payment.
 * User rosters are never edited by the CPU's market policy. */
import type {USMarketContext} from './market-context';
import {usWinterRecruitmentView} from './winter-recruitment';
import {chooseUSRecruitmentPlacement,releaseUSMinorInPlace} from './recruitment-transactions';
import {isPitcher} from '../../league/players';
import {refreshUSLiveMarketBudgets} from './live-market-budgets';
import {admitUSWinterReleasedPlayers} from './live-market-entrants';
type Winter=USMarketContext;
export function resolveUSCPUOrganizationBlocks(s:Winter):boolean {
 const w=s.winter!,m=s.offseason.market!,n=s.offseason.minorMarket!,handled=new Set<string>();let changed=false;
 for(const blocked of w.marketBlocks??[]){
  const {id,clubId:club}=blocked;if(blocked.reason!=='organization175'||club===s.userClub||handled.has(club))continue;
  const major=m.pendingRoster?.includes(id),market=major?m:n,t=market.talks[id];if(!t?.offers[club])continue;
  const view=usWinterRecruitmentView(s),proposal=chooseUSRecruitmentPlacement(view,club,s.personnel.players[id]!);
  const reserved=Object.values(m.talks).filter(t=>!t.signed&&!t.unsigned).reduce((v,t)=>v+(t.offers[club]?.bonusUSD??0),0)+Object.values(n.talks).filter(t=>!t.signed&&!t.unsigned).reduce((v,t)=>v+(t.offers[club]?.bonusUSD??0)+(t.offers[club]?.terminationGuaranteeUSD??0),0)+(n.budgets[club]!.reservedTerminationUSD??0);
  const roster=proposal?w.organizations[club]?.[proposal.level]:undefined;
  const replacesSameLevel=!major&&n.talks[id]!.offers[club]?.level===proposal?.level;
  const validAfterRelease=!roster||replacesSameLevel||roster.length>18&&roster.some(pid=>pid!==proposal?.releaseId&&isPitcher(s.personnel.players[pid]!));
  if(proposal?.releaseId&&validAfterRelease&&proposal.releaseUSD<=m.budgets[club]!.cashUSD-reserved){
   const releaseId=proposal.releaseId;
   releaseUSMinorInPlace(view,releaseId,true);delete s.placements[releaseId];
   n.budgets[club]!.reservedTerminationUSD=Math.max(0,(n.budgets[club]!.reservedTerminationUSD??0)-proposal.releaseUSD);
   refreshUSLiveMarketBudgets(s);
   handled.add(club);
  }else {
   // RC1 forbids a forced 40-man release or an inferior acquisition. The
   // rejected CPU bid stays visible; another valid bidder may now win.
   delete t.offers[club];delete t.interest[club];
   market.decisions.push({round:market.round,date:s.date,id,clubId:club,kind:'withdraw'});
  }
  changed=true;
 }
 if(changed)admitUSWinterReleasedPlayers(s);return changed;
}
