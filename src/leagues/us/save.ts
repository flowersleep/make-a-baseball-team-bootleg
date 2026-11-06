import {RELEASE} from '../../core/version';
import type {SaveFile} from '../../save/format';
import type {USGameState} from './state';
import {US_SAVE_FORMAT,US_SAVE_SIM,validUSGameState} from './save-check';
import {USRuleError} from './types';
import {usSavePhase} from './save-phase';
export function makeUSSave(state:USGameState,now=new Date()):SaveFile {
 if(!validUSGameState(state))throw new USRuleError('roster');
 return {format:US_SAVE_FORMAT,version:1,sim:US_SAVE_SIM,release:RELEASE,seed:state.seed,savedAt:now.toISOString(),snapshot:{at:{year:state.year,phase:usSavePhase(state)},state},inputs:[]};
}
