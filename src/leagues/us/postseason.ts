import { USRuleError } from './types';
export interface USSeries { id:string; high:string; low:string; winsNeeded:2|3|4; homeOrder:('high'|'low')[] }
export function series(id:string,high:string,low:string,winsNeeded:2|3|4):USSeries {
  if(!high||!low||high===low||![2,3,4].includes(winsNeeded))throw new USRuleError('clubs');
  return {id,high,low,winsNeeded,homeOrder:winsNeeded===2?['high','high','high']:winsNeeded===3?['high','high','low','low','high']:['high','high','low','low','low','high','high']};
}
// Seeds come only from qualifyUSLeague in tiebreak.ts: division titles and wild-card
// ties have different candidate pools and cannot be resolved by sorting all 16 clubs once.
const seedsValid=(seeds:readonly string[])=>{if(seeds.length!==6||new Set(seeds).size!==6||seeds.some(s=>!s))throw new USRuleError('clubs');};
export function wildCardSeries(seeds:readonly string[],prefix:string):USSeries[]{seedsValid(seeds);return [series(`${prefix}:wc36`,seeds[2]!,seeds[5]!,2),series(`${prefix}:wc45`,seeds[3]!,seeds[4]!,2)];}
export function divisionSeries(seeds:readonly string[],winner36:string,winner45:string,prefix:string):USSeries[]{
  seedsValid(seeds);
  if(![seeds[2],seeds[5]].includes(winner36)||![seeds[3],seeds[4]].includes(winner45))throw new USRuleError('clubs');
  // Fixed bracket: an upset never reseeds the wild cards.
  return [series(`${prefix}:ds1`,seeds[0]!,winner45,3),series(`${prefix}:ds2`,seeds[1]!,winner36,3)];
}
