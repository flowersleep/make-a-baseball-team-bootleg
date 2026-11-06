/** Read-only source-manager proposal. It never grants consent, clears waivers,
 * selects a contract or changes an official roster by constructing a plan. */
import type {USMarketContext} from './market-context';
import {usMarketActiveSize,usArrivalRosterSizes} from './arrival-roster-plan';
import type {USOrganization} from './player-supply';
import {assignHistoricalOrganization,assignUSOrganizationBySizes} from './historical-supply';
import {chooseUSMajorOpeningRoster} from './expansion-rosters';
import {optionEligibility} from './roster';
import {usLiveWinterRosterContext} from './live-roster-context';
import {usSavedRule5Restriction} from './rule5-restrictions';
import {chooseUSAssignmentResponse} from './assignment-decisions';
import {retainedMinorAssignmentSalary} from './live-market-waivers';
import {keepValue,isPitcher} from '../../league/players';
import {USRuleError,MINOR_LEVELS} from './types';
import {usOpeningSelectionProblem} from './opening-selection';
export interface USOpeningRosterPlan {
 year:number;clubId:string;organizations:USOrganization;activeSize?:26|28;
 actions:{id:string;level:keyof USOrganization;kind:'active'|'minor'|'option';requires:'none'|'consent'|'waivers'|'injury'}[];
}
type Winter=USMarketContext;
export function proposeUSOpeningRoster(s:Winter,club:string,fixedMajor?:readonly string[],receivingSizes?:Record<keyof USOrganization,number>):USOpeningRosterPlan {
 const w=s.winter,year=s.year+1;if(!w||Number(s.date.slice(0,4))!==year||!s.records.expansionCompleted)throw new USRuleError('calendar');
 const personnel=s.personnel,ids=personnel.rights[club]!,players=ids.map(id=>personnel.players[id]!),forty=new Set(personnel.reserve40[club]);
 const activeSize=s.playing?.season.trainingReserve?.includes(club)?26:usMarketActiveSize(s),sizes=receivingSizes??usArrivalRosterSizes(s,club,activeSize);
 const assign=s.playing||receivingSizes?assignUSOrganizationBySizes:assignHistoricalOrganization;
 if(fixedMajor&&usOpeningSelectionProblem(fixedMajor,[...forty],personnel.players,activeSize))throw new USRuleError('roster');
 let org=assign(players,forty,fixedMajor??chooseUSMajorOpeningRoster(personnel,club,activeSize),sizes);
 const forced=new Set<string>();
 for(let n=0;!fixedMajor&&n<40;n++){
  let changed=false;
  for(const id of forty){
   if(org.MLB.includes(id))continue;
   const context=usLiveWinterRosterContext(s,id),p=personnel.players[id]!,f=context.facts,level=MINOR_LEVELS.find(l=>org[l].includes(id))!;
   const value=chooseUSAssignmentResponse(s.seed,year,p,org.MLB.map(pid=>personnel.players[pid]!),{receiptId:`opening-proposal:${year}:${id}`,retainedSalaryUSD:retainedMinorAssignmentSalary(s,id,club,level),electionReceivableUSD:0,mayRefuse:f.majorServiceDays>=860,mayElectFreeAgency:false});
   if(!usSavedRule5Restriction(s.playing??s,id,s.date)&&value.decision!=='refuse')continue;
   forced.add(id);
   const remove=org.MLB.filter(pid=>!forced.has(pid)&&!usSavedRule5Restriction(s.playing??s,pid,s.date)&&isPitcher(personnel.players[pid]!)===isPitcher(p)&&!(personnel.players[pid]!.position==='C'&&p.position!=='C')).sort((a,b)=>keepValue(personnel.players[a]!,year)-keepValue(personnel.players[b]!,year))[0];
   if(!remove)throw new USRuleError('roster');
   org=assign(players,forty,[...org.MLB.filter(pid=>pid!==remove),id],sizes);changed=true;break;
  }
  if(!changed)break;if(n===39)throw new USRuleError('roster');
 }
 const preparation=s.setup.entry==='afterMinors'&&year===s.setup.foundingYear+1&&s.setup.expansion.some(c=>c.id===club);
 const actions:USOpeningRosterPlan['actions']=[];
 for(const [level,players] of Object.entries(org) as [keyof USOrganization,string[]][])for(const id of players){
  const context=usLiveWinterRosterContext(s,id),f=context.facts;
  if(level==='MLB'){actions.push({id,level,kind:'active',requires:f.injured?'injury':'none'});continue;}
  if(!forty.has(id)){actions.push({id,level,kind:'minor',requires:'none'});continue;}
  const eligibility=preparation?'allowed':optionEligibility({...f,on40:true,active:true,consents:false});
  actions.push({id,level,kind:'option',requires:eligibility==='notActive'?'injury':eligibility==='allowed'?'none':eligibility});
 }
 if(MINOR_LEVELS.some(l=>org[l].length<18))throw new USRuleError('roster');
 return {year,clubId:club,organizations:org,actions,...(s.playing?{activeSize}:{})};
}
