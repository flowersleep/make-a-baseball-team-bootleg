/** Actual postseason gate accounting: CBA X (2022-26) and public MLR45 distribution.
 * Annual non-WS assessments and visitor travel costs are explicit inputs, not assumptions. */
import {US_ECONOMY} from './economy';
import type {USMajorPostseason,USPostRound} from './postseason-flow';
import {USRuleError} from './types';

export interface USPostseasonGameAttendance {gameId:string;paidAttendance:number;visitorTravelUSD:number}
export interface USPostseasonFinanceInput {
  postseason:USMajorPostseason;games:readonly USPostseasonGameAttendance[];
  /** WS15% is public MLR45; the other rates require approved annual/game-specific facts. */
  leagueAssessment:Record<USPostRound,number>;
  /** CBA X(D)(5) requires a pro-rata guarantee increase if WS ticket prices are raised. */
  playerPoolGuaranteeMultiplier:number;
  policyReceiptId:string;
}
export interface USPostseasonClubMoney {
  gateShareUSD:number;concessionsUSD:number;homeOperationsUSD:number;
  travelUSD:number;travelReimbursementUSD:number;netUSD:number;
}
export interface USPostseasonFinanceReceipt {
  year:number;policyReceiptId:string;
  gateUSD:number;leagueAssessmentUSD:number;poolContributionsUSD:number;
  leaguePoolGuaranteeTopUpUSD:number;
  poolRoundingResidualUSD:number;
  clubs:Record<string,USPostseasonClubMoney>;
  /** These amounts belong to players; do not credit them as club operating revenue. */
  playerPools:Record<string,{share:number;fromGateUSD:number;minimumUSD:number;totalUSD:number;leagueTopUpUSD:number}>;
  games:{id:string;home:string;away:string;round:USPostRound;number:number;gateUSD:number;assessmentUSD:number;poolUSD:number;travelReimbursementUSD:number;clubShareUSD:number}[];
}
const integer=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const cents=(n:number)=>Math.round(n*100);
const usd=(n:number)=>n/100;
const poolGames:Record<USPostRound,number>={wc:2,ds:3,lcs:4,ws:4};
export function settleUSPostseasonFinance(input:USPostseasonFinanceInput):USPostseasonFinanceReceipt {
  const p=input.postseason;
  if(!p.champion||!input.policyReceiptId||!Number.isFinite(input.playerPoolGuaranteeMultiplier)||input.playerPoolGuaranteeMultiplier<1||Object.values(input.leagueAssessment).length!==4||(['wc','ds','lcs','ws'] as const).some(r=>!Number.isFinite(input.leagueAssessment[r])||input.leagueAssessment[r]<0||input.leagueAssessment[r]>0.4)||input.leagueAssessment.ws!==0.15)throw new USRuleError('contract');
  const attendance=new Map(input.games.map(g=>[g.gameId,g]));
  if(attendance.size!==input.games.length||attendance.size!==p.scores.length||new Set(p.scores.map(g=>g.id)).size!==p.scores.length)throw new USRuleError('calendar');
  const clubs:Record<string,USPostseasonClubMoney>={},rows:USPostseasonFinanceReceipt['games']=[],seen=new Set<string>();
  const get=(id:string)=>clubs[id]??=( {gateShareUSD:0,concessionsUSD:0,homeOperationsUSD:0,travelUSD:0,travelReimbursementUSD:0,netUSD:0});
  let totalGate=0,totalAssessment=0,pool=0;
  for(const series of p.series){
    if(!series.winner||![series.high,series.low].includes(series.winner))throw new USRuleError('calendar');
    for(const [index,id] of series.gameIds.entries()){
      const score=p.scores.find(g=>g.id===id),g=attendance.get(id),number=index+1;
      if(!score||seen.has(id)||!g||!integer(g.paidAttendance)||g.paidAttendance>US_ECONOMY.capacity||!Number.isFinite(g.visitorTravelUSD)||g.visitorTravelUSD<0||![series.high,series.low].includes(score.home)||![series.high,series.low].includes(score.away)||score.home===score.away)throw new USRuleError('calendar');seen.add(id);
      const gate=cents(g.paidAttendance*US_ECONOMY.ticketPrice),assessment=Math.round(gate*input.leagueAssessment[series.round]),travel=cents(g.visitorTravelUSD);
      const reimbursement=series.round==='wc'&&number<=2?Math.min(travel,10000000,gate-assessment):0;
      const contribution=number<=poolGames[series.round]?Math.round((gate-(series.round==='wc'?reimbursement:0))*0.6):0;
      const remaining=gate-assessment-contribution-reimbursement;if(remaining<0)throw new USRuleError('contract');
      const first=[score.home,score.away].sort()[0]!,half=Math.floor(remaining/2);
      get(score.home).gateShareUSD+=usd(half+(first===score.home?remaining%2:0));get(score.away).gateShareUSD+=usd(half+(first===score.away?remaining%2:0));
      get(score.home).concessionsUSD+=g.paidAttendance*US_ECONOMY.concessionsPerFan;get(score.home).homeOperationsUSD+=US_ECONOMY.gameOperations;
      get(score.away).travelUSD+=usd(travel);get(score.away).travelReimbursementUSD+=usd(reimbursement);
      totalGate+=gate;totalAssessment+=assessment;pool+=contribution;
      rows.push({id,home:score.home,away:score.away,round:series.round,number,gateUSD:usd(gate),assessmentUSD:usd(assessment),poolUSD:usd(contribution),travelReimbursementUSD:usd(reimbursement),clubShareUSD:usd(remaining)});
    }
  }
  if(seen.size!==p.scores.length)throw new USRuleError('calendar');
  for(const row of Object.values(clubs))row.netUSD=Math.round((row.gateShareUSD+row.concessionsUSD+row.travelReimbursementUSD-row.homeOperationsUSD-row.travelUSD)*100)/100;
  const ws=p.series.filter(s=>s.round==='ws');if(ws.length!==1||ws[0]!.winner!==p.champion)throw new USRuleError('calendar');
  const playerPools:USPostseasonFinanceReceipt['playerPools']={};let topUp=0;
  const allocation=(club:string,share:number,minimum:number)=>{
    if(playerPools[club])throw new USRuleError('calendar');
    const fromGate=Math.round(pool*share),min=Math.round(minimum*100*input.playerPoolGuaranteeMultiplier),supplement=Math.max(0,min-fromGate);topUp+=supplement;
    playerPools[club]={share,fromGateUSD:usd(fromGate),minimumUSD:usd(min),totalUSD:usd(fromGate+supplement),leagueTopUpUSD:usd(supplement)};
  };
  allocation(p.champion,0.36,4608000);allocation(ws[0]!.high===p.champion?ws[0]!.low:ws[0]!.high,0.24,3072000);
  for(const round of ['lcs','ds','wc'] as const){
    const series=p.series.filter(s=>s.round===round),expected=round==='lcs'?2:4;if(series.length!==expected)throw new USRuleError('calendar');
    for(const s of series)allocation(s.high===s.winner?s.low:s.high,round==='lcs'?0.12:round==='ds'?0.0325:0.0075,round==='lcs'?1536000:round==='ds'?416000:96000);
  }
  const allocated=Object.values(playerPools).reduce((sum,row)=>sum+cents(row.fromGateUSD),0);
  return {year:p.year,policyReceiptId:input.policyReceiptId,gateUSD:usd(totalGate),leagueAssessmentUSD:usd(totalAssessment),poolContributionsUSD:usd(pool),leaguePoolGuaranteeTopUpUSD:usd(topUp),poolRoundingResidualUSD:usd(pool-allocated),clubs,playerPools,games:rows};
}
