/** F1 baseline plugged into the source game's published attendance formula. No Korean market/boom factors. */
import { rng } from '../../draftroom';
import { FANS } from '../../league/tuning';
import { US_ECONOMY } from './economy';
import { USRuleError } from './types';
import { validISODate } from './calendar';
import {SOURCE_FINANCIAL_SCENARIOS} from '../../league/financial-scenario-rules';
export interface USGateInput {seed:string;gameId:string;date:string;wins:number;losses:number;interest:number;priceMultiplier:number;capacity:number;baseline:number;visitorBaseline:number;scenario?:'unpopular'}
const DAYS=[1.3,0.8,0.82,0.85,0.95,1.25,1.35];
const MONTHS:Record<number,number>={3:1.05,4:0.95,5:1.05,6:1.02,7:0.95,8:0.95,9:1.02,10:1.05};
export function usAttendance(input:USGateInput):number {
 if(input.scenario!==undefined&&input.scenario!=='unpopular')throw new USRuleError('contract');
 if(!validISODate(input.date)||!Number.isSafeInteger(input.wins)||input.wins<0||!Number.isSafeInteger(input.losses)||input.losses<0||![input.interest,input.priceMultiplier,input.capacity,input.baseline,input.visitorBaseline].every(Number.isFinite)||input.priceMultiplier<=0||input.capacity<0||input.baseline<0||input.visitorBaseline<0)throw new USRuleError('calendar');
 const g=input.wins+input.losses,pct=g?input.wins/g:0.5;
 const mood=input.interest+(pct-0.5)*FANS.inSeasonWin*Math.min(1,g/40);
 const day=DAYS[new Date(input.date+'T12:00:00Z').getUTCDay()]!,month=MONTHS[Number(input.date.slice(5,7))]??1;
 const visitors=1+((input.visitorBaseline-US_ECONOMY.baselineAttendance)/US_ECONOMY.baselineAttendance)*FANS.visitorWeight;
 const random=rng(`${input.seed}|gate|${input.gameId}`);
 const demand=input.baseline*(input.scenario?SOURCE_FINANCIAL_SCENARIOS.unpopular.crowd!:1)*Math.max(0.45,1+FANS.moodWeight*mood)*day*month*visitors*input.priceMultiplier**-FANS.elasticity*(0.92+random()*0.16);
 return Math.round(Math.max(0,Math.min(input.capacity,demand)));
}
