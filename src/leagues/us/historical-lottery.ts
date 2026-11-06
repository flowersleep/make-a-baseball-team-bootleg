/** User-approved lottery-only reconstruction from the eleven observed seasons.
 * It does not draft players, change their contracts, or invent bootstrap games. */
import {rng} from '../../draftroom';
import {US_OFFICIAL_LOTTERY_WEIGHTS_18,drawUSAmateurLottery,usLotteryEligible,type USLotteryDraw} from './amateur-rules';
import {usFixedClubClassification} from './club-classification';
import type {USScore} from './season';
import {USRuleError} from './types';
export interface USHistoricalLotteryYear {
 seasonYear:number;draftYear:number;basis:'recorded-season-lottery-only';
 draw:USLotteryDraw;tieDraws:{clubId:string;roll:number}[];
}
export interface USHistoricalLotteryBook {
 version:1;seed:string;firstRecordedSeason:number;
 /** The approved reconstruction starts here; no earlier draft is asserted. */
 initialization:'first-recorded-season';years:USHistoricalLotteryYear[];
}
export function reconstructUSHistoricalLotteries(seed:string,seasons:readonly {year:number;scores:readonly USScore[];qualifiers:readonly string[]}[]):USHistoricalLotteryBook {
 if(!seed||!seasons.length||seasons.some((s,i)=>!Number.isSafeInteger(s.year)||i>0&&s.year!==seasons[i-1]!.year+1))throw new USRuleError('calendar');
 const book:USHistoricalLotteryBook={version:1,seed,firstRecordedSeason:seasons[0]!.year,initialization:'first-recorded-season',years:[]};
 const records=new Map<number,Record<string,{wins:number;games:number}>>();
 for(const season of seasons){
  const rows:Record<string,{wins:number;games:number}>={};
  for(const game of season.scores)if(game.level==='MLB'){
   if(game.hs===game.as)throw new USRuleError('clubs');
   const h=rows[game.home]??={wins:0,games:0},a=rows[game.away]??={wins:0,games:0};h.games++;a.games++;(game.hs>game.as?h:a).wins++;
  }
  const clubs=Object.keys(rows),year=season.year+1,ties=new Map<string,number>();records.set(season.year,rows);
  if(clubs.length!==30||season.qualifiers.length!==12||new Set(season.qualifiers).size!==12||season.qualifiers.some(id=>!rows[id]))throw new USRuleError('clubs');
  const roll=(id:string)=>{if(!ties.has(id))ties.set(id,rng(`${seed}|us-amateur-order-final-tie|${year}|${id}`)());return ties.get(id)!};
  const ordered=clubs.filter(id=>!season.qualifiers.includes(id)).sort((a,b)=>{
   for(let at=season.year;at>=book.firstRecordedSeason;at--){const ar=records.get(at)?.[a],br=records.get(at)?.[b];if(!ar||!br)break;const diff=ar.wins*br.games-br.wins*ar.games;if(diff)return diff;}
   return roll(a)-roll(b)||a.localeCompare(b,'en');
  });
  const previous=book.years.at(-1)?.draw.picks??[],twoAgo=book.years.at(-2)?.draw.picks??[];
  const draw=drawUSAmateurLottery(`${seed}|${year}`,ordered.map((club,i)=>{
   const payee=usFixedClubClassification(club,false).payee;
   return {club,weight:US_OFFICIAL_LOTTERY_WEIGHTS_18[i]!,eligible:usLotteryEligible({payee,previousPayee:payee,previousLottery:previous.includes(club),twoYearsAgoLottery:twoAgo.includes(club),firstRoundForfeited:false})};
  }));
  book.years.push({seasonYear:season.year,draftYear:year,basis:'recorded-season-lottery-only',draw,tieDraws:[...ties].map(([clubId,roll])=>({clubId,roll}))});
 }
 return book;
}
export function validateUSHistoricalLotteries(book:USHistoricalLotteryBook):void {
 if(!book||book.version!==1||!book.seed||!Number.isSafeInteger(book.firstRecordedSeason)||book.initialization!=='first-recorded-season'||!Array.isArray(book.years))throw new USRuleError('draftState');
 for(const [i,row] of book.years.entries()){
  if(row.seasonYear!==book.firstRecordedSeason+i||row.draftYear!==row.seasonYear+1||row.basis!=='recorded-season-lottery-only'||row.draw.seed!==`${book.seed}|${row.draftYear}`||row.draw.entries.length!==18||row.draw.entries.some((r,n)=>r.weight!==US_OFFICIAL_LOTTERY_WEIGHTS_18[n]))throw new USRuleError('draftState');
  if(JSON.stringify(drawUSAmateurLottery(row.draw.seed,row.draw.entries))!==JSON.stringify(row.draw)||row.tieDraws.some(r=>r.roll!==rng(`${book.seed}|us-amateur-order-final-tie|${row.draftYear}|${r.clubId}`)()))throw new USRuleError('draftState');
  for(const e of row.draw.entries){const payee=usFixedClubClassification(e.club,false).payee;if(e.eligible!==usLotteryEligible({payee,previousPayee:payee,previousLottery:book.years[i-1]?.draw.picks.includes(e.club)??false,twoYearsAgoLottery:book.years[i-2]?.draw.picks.includes(e.club)??false,firstRoundForfeited:false}))throw new USRuleError('draftState');}
 }
}
