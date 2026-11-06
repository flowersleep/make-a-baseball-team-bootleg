import type {GameDate} from '../../model/types';
import type {USGameState} from './state';

/** Metadata for the existing shared save-slot UI; simulation phase remains in state. */
export function usSavePhase(s:USGameState):GameDate['phase'] {
 if(s.phase==='offseason')return 'offseason';
 if('season' in s)return s.season.postseason?'postseason':'regularSeason';
 return 'founding';
}
