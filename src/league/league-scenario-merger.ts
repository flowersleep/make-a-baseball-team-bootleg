import {k} from '../i18n';
import {foundingSavedMessage} from './profile-founding';
import {leagueScenario,scenarioClubName} from '../content/scenarios/catalog';
import {takeOver} from './takeover';
import {keepValue} from './players';
import {removeFromRoster} from './offseason';
import {noteMove} from './moves';
import {chooseActive} from './manager';
import {registeredIds,type ExpansionSettings,type LeagueState} from './state';
import {budgetFor} from './expansion-budget';
import {baseSupport,setGoals} from './parent';
import {leagueProfile} from '../rules/profile';

const NEW='npb-p04',MERGED='npb-p02';
/** Approved A: retain twelve fixture identities; Sendai's slot becomes the new fictional club. */
export function foundMergerCareer(s:LeagueState,settings:ExpansionSettings):void {
  if(s.league!=='npb'||s.user||settings.leagueScenario!=='npbRealignment')throw Error('Invalid merger start');
  const candidates=[...registeredIds(s,NEW),...registeredIds(s,MERGED)];
  const protectedIds=new Set(candidates.sort((a,b)=>keepValue(s.players[b]!,s.year)-keepValue(s.players[a]!,s.year)||a.localeCompare(b)).slice(0,25));
  const pool=candidates.filter(id=>!protectedIds.has(id));
  const limit=leagueProfile().rules.league.rosterLimit;
  if(pool.length<limit)throw Error('Merger distribution needs the generated registered roster');
  takeOver(s,{...settings,takeoverClub:NEW,leagueScenario:'takeoverFree'});
  const u=s.user!,team=s.teams.find(t=>t.id===NEW)!,def=leagueScenario('npbRealignment')!;
  u.settings={...u.settings,...settings,start:'found',scenario:null,cityId:'sendai',promotion:'immediate',stadium:'existing'};
  const budget=budgetFor(u.settings);
  u.fund=budget.fund;u.payrollBudget=budget.payrollBudget;u.support=baseSupport(settings.parentType,settings.financePlan);
  u.takeoverPayrollBase=u.payrollBudget;u.ledger=[];u.settledAt=0;u.firstTeamYear=s.year;u.managementSince=s.year;
  u.scenario={status:'active'};u.leagueScenario={id:def.id,since:s.year,seasons:[],initialPayroll:u.payrollBudget,events:['merger','protected:25']};
  team.name=settings.name.trim()||scenarioClubName('sendai');team.short=settings.short.trim()||scenarioClubName('sendai','short');
  team.founded=s.year;team.firstTeamFrom=s.year;team.kind='expansion';team.color=settings.color;
  for(const p of Object.values(s.players))if(p.teamId===NEW){
    removeFromRoster(s,p);noteMove(s,p,'special',NEW,MERGED);p.teamId=MERGED;if(p.contract)p.contract.teamId=MERGED;s.rosters[MERGED]!.third.push(p.id);
  }
  for(const [label,amount] of [[k('league.expansion.foundClub.b77f9a73'),budget.entryFee],[k('league.expansion.foundClub.db42ddad'),budget.developmentFund],[foundingSavedMessage('deposit'),budget.deposit]] as const){
    u.fund-=amount;u.ledger.push({year:s.year,label,amount:-amount,capital:true});
  }
  u.foundingDeposit={amount:budget.deposit,paidIn:s.year,returnIn:s.year+leagueProfile().founding!.depositReturnAfter};
  s.pending={kind:'released',candidates:pool,max:limit,mergerDraft:true};
  setGoals(s,s.year);
}

export function finishMergerDraft(s:LeagueState,ids:string[]):void {
  const d=s.pending;if(d?.kind!=='released'||!d.mergerDraft)throw Error('No merger distribution');
  if(ids.length!==d.max||new Set(ids).size!==ids.length||ids.some(id=>!d.candidates.includes(id)||s.players[id]?.teamId!==MERGED))throw Error('Select the complete merger roster');
  for(const id of ids){
    const p=s.players[id]!;removeFromRoster(s,p);noteMove(s,p,'special',MERGED,NEW);p.teamId=NEW;if(p.contract)p.contract.teamId=NEW;s.rosters[NEW]!.third.push(id);
  }
  for(const id of [NEW,MERGED]){
    const active=chooseActive(s,id);s.rosters[id]!.active=active;
    s.rosters[id]!.futures=Object.values(s.players).filter(p=>p.teamId===id&&p.status==='active'&&!active.includes(p.id)).map(p=>p.id);
    s.rosters[id]!.third=[];
  }
  s.user!.leagueScenario!.events.push('distributionDraft');s.pending=null;
}
