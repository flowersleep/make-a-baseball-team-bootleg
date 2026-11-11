import type { LeagueState } from '../../src/league/state';
import type { ProfileFinanceEstimateBook } from '../../src/league/profile-finance-estimates';
import { profileFastFinanceBounds } from '../../src/league/profile-finance-validation';
import { profileMinorPayProjection } from '../../src/league/profile-major-payroll';
import { assessProfileCbt, settleProfileF1 } from '../../src/league/profile-major-finance';
import { MLB_PROFILE } from '../../src/rules/profiles/mlb';

/** TEST ONLY: explicit synthetic twenty-year financial evidence for codec/administrative tests.
 * This is not generated game history or a production migration. Each year has one hypothetical
 * Rookie contract per original club, then that minor-only player is considered archived/pruned.
 * All projection costs use the existing T0/F1 calculators. No actual pay, games, service, cash
 * transfers, present player contracts or RNG are created/changed by this fixture helper. */
export function attachSyntheticClosedMlbFinanceHistory(s: LeagueState): void {
  const bounds=profileFastFinanceBounds(s.era??0),profile=MLB_PROFILE,ids=Object.keys(profile.founding!.baseLeagues);
  if(s.league!=='mlb'||s.leagueVersion!==profile.version||s.year<=bounds.lastFastYear||s.profileFinanceEstimates)throw new Error('Synthetic finance fixture requires a current-profile post-bootstrap administrative state');
  const initial=profile.founding!.budgetPlans!.standard.fund,economy=profile.economy!;
  const book:ProfileFinanceEstimateBook={schema:1,basis:'F-est',origin:{year:bounds.firstYear,lastFastYear:bounds.lastFastYear,source:'approved-standard-operating-plan',plan:'standard',openingCash:initial,clubIds:ids},
    clubs:Object.fromEntries(ids.map(id=>[id,{openingCash:initial,cash:initial,consecutiveOverages:0}])),seasons:[],fastClosures:[]};
  for(let year=bounds.firstYear;year<=bounds.lastFastYear;year++){
    const projection=year===bounds.firstYear?'initial-minor-contract-projection' as const:'annual-contract-projection' as const;
    const receipts:{id:string;basePaid:number;basis:'conservative-bootstrap'}[]=[];
    for(const id of ids){
      const playerId=`test-only-pruned:${id}:${year}`;
      if(s.players[playerId])throw new Error('Synthetic archive ID collides with a real fixture player');
      const basePaid=profileMinorPayProjection({level:'Rookie',firstSignedOn:`${year}-07-15`,firstSignedBasis:'historical-S15'},year).amount;
      const cbt=assessProfileCbt(profile.competitiveBalanceTax!,year,id,30,[],book.clubs[id]!.consecutiveOverages);
      const annual=settleProfileF1({year,clubId:id,plan:'standard',basis:'F-est',phase:'major',homeGames:81,attendance:81*economy.major!.baselineAttendance,
        majorPayroll:0,minorPayroll:basePaid,bonuses:0,construction:0,cbt,postseasonNet:0,transfersIn:0,transfersOut:0});
      const club=book.clubs[id]!,openingCash=club.cash;club.cash=Math.round((openingCash+annual.net)*1000)/1000;club.consecutiveOverages=cbt.consecutiveOverages;
      book.seasons.push({...annual,openingCash,closingCash:club.cash,projection,cbt});
      receipts.push({id:playerId,basePaid,basis:'conservative-bootstrap'});
    }
    book.fastClosures!.push({year,receiptCount:receipts.length,receipts,projection});
  }
  s.profileFinanceEstimates=book;
  if(s.year>bounds.lastSimulatedYear)delete s.profileHistory;
  else s.profileHistory={kind:'simulated',throughYear:bounds.lastSimulatedYear};
}
