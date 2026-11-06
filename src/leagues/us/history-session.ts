import {createUSHistoryCheckpoint,advanceUSHistory,type USHistoryProgress} from './historical-initializer';
import {createUSHistoricalRuntime,maintainUSHistoricalFixedRoster,US_HISTORY_POLICY_KEY} from './historical-runtime';
import type {USGameState} from './state';
import {USRuleError} from './types';
import {openUSFoundingSeason} from './founding-session';

export function startUSHistory(source:Extract<USGameState,{phase:'setup'}>):Extract<USGameState,{phase:'history'}>{
 const originals=source.clubs.filter(c=>!source.setup.expansion.some(e=>e.id===c.id));
 return {...structuredClone(source),phase:'history',history:createUSHistoryCheckpoint({seed:source.seed,foundingYear:source.year,clubs:originals,policyKey:US_HISTORY_POLICY_KEY})};
}
export async function stepUSHistory(source:USGameState,maxGames=512,onProgress?:(progress:USHistoryProgress)=>void):Promise<USGameState>{
 if(source.phase!=='history')throw new USRuleError('calendar');
 const state=structuredClone(source),runtime=createUSHistoricalRuntime({bootstrapProfessionalSeasons:'unknown',openingRoster:maintainUSHistoricalFixedRoster});
 await advanceUSHistory(state.history,runtime,{maxGames,maxStages:1,onProgress:progress=>{if(progress.seasonGames%32===0||progress.stage!=='regular')onProgress?.(progress)}});
 return state.history.stage==='complete'?openUSFoundingSeason(state):state;
}
