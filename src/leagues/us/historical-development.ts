/** Source ability development used by both the historical career and later American winters.
 * US entry, contracts, service, roster rights and military rules never enter the KBO offseason.
 */
import type {Player} from '../../model/types';
import {rng} from '../../draftroom';
import {SIM_VERSION} from '../../core/version';
import {developPlayer,growthScale,retirementChance,type Coaching} from '../../league/offseason';
import {driftPotential} from '../../league/scouting';
import {changePosition,positionMove} from '../../league/positions';
import {learnWinter} from '../../league/newpitch';
import {twoWayWinter} from '../../league/twoway';
import {addInto,emptyBat,emptyPit,type LeagueState,type SeasonLine} from '../../league/state';
import type {USLevel} from './player-supply';
import {USRuleError} from './types';

export interface USWinterPlayerFacts {lostDays:number;growthScale:number;coaching?:Coaching;slower?:number}
export interface USWinterResult {players:Record<string,Player>;retired:string[]}

/** Project five separate minor lines only for the original growth formula. Never write a
 * fabricated "futures" career line. A training day must be an observed third-squad day;
 * rostered affiliates' off days and offseason paid training are not third-squad days.
 */
export function sourceUSGrowthScale(player:Player,year:number,lines:Record<USLevel,Record<string,SeasonLine>>,thirdSquadDays:number):number {
 if(!Number.isSafeInteger(thirdSquadDays)||thirdSquadDays<0)throw new USRuleError('roster');
 const minor=Object.entries(lines).filter(([level])=>level!=='MLB').map(([,rows])=>rows[player.id]).filter((v):v is SeasonLine=>!!v);
 const bat=emptyBat(),pit=emptyPit();let hasBat=false,hasPit=false;
 for(const line of minor){if(line.bat){addInto(bat,line.bat);hasBat=true}if(line.pit){addInto(pit,line.pit);hasPit=true}}
 const major=lines.MLB[player.id];
 const projection:Player={...player,career:[...player.career.filter(row=>row.year!==year),
  ...(major?[{year,teamId:major.teamId,age:0,days:major.days,bat:major.bat,pit:major.pit,war:0}]:[]),
  {year,teamId:player.teamId??'',level:'futures',age:0,days:0,bat:hasBat?bat:null,pit:hasPit?pit:null,war:0,thirdDays:thirdSquadDays}]};
 return growthScale(projection,year,true);
}

/** Same source pitch-learning, secondary-side, hidden-potential, aging, position and
 * retirement functions. All recorded-season growth inputs are explicit; bootstrap
 * callers use the source's neutral scale 1. No fake WAR is fed to retirementChance.
 */
export function developUSWinter(seed:string,year:number,source:Record<string,Player>,facts:Record<string,USWinterPlayerFacts>,knownRecords:boolean):USWinterResult {
 if(!seed||!Number.isSafeInteger(year)||typeof knownRecords!=='boolean')throw new USRuleError('calendar');
 // Source fastOffseason develops active players only; recorded offseason also
 // develops unsigned professionals. Neither route silently turns them into retirees.
 const developing=Object.values(source).filter(p=>(p.status==='active'||knownRecords&&p.status==='freeAgent')&&p.proSince<=year);
 const active=developing.filter(p=>p.status==='active');
 for(const p of developing){const f=facts[p.id];if(!f||!Number.isSafeInteger(f.lostDays)||f.lostDays<0||!Number.isFinite(f.growthScale)||f.growthScale<0||f.slower!==undefined&&(!Number.isFinite(f.slower)||f.slower<0||f.slower>1))throw new USRuleError('roster')}
 const players=structuredClone(source);
 // These two source routines only read seed/year/players/user/clubs. A complete neutral
 // context keeps their public API while preventing a KBO roster or contract transition.
 const context:LeagueState={sim:SIM_VERSION,seed,year,phase:'offseason',teams:[],players,rosters:{},schedule:[],next:0,scores:[],lines:{},arms:{},rotation:{},injuries:{},away:{},countedThrough:null,postseason:[],history:[],international:[],user:null,pending:null,offseason:null,futures:null};
 learnWinter(context,year);twoWayWinter(context,year);
 for(const original of developing){const p=players[original.id]!,f=facts[p.id]!;
  driftPotential(p,year,rng(`${seed}|potential|${year}|${p.id}`));
  developPlayer(p,year,f.lostDays,rng(`${seed}|develop|${year}|${p.id}`),f.growthScale,f.coaching??{},f.slower??0);
  const move=positionMove(p);if(move)changePosition(p,move);
 }
 const retired:string[]=[],r=rng(`${seed}|${knownRecords?'retire':'bootstrap'}|${year}`);
 for(const original of active){const p=players[original.id]!;if(r()<retirementChance(p,year+1,knownRecords)||p.life?.careerOver){p.status='retired';p.teamId=null;p.contract=null;retired.push(p.id)}}
 return {players,retired};
}
