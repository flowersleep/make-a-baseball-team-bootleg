/** An ephemeral transaction view. A playing-season view is never persisted as
 * a completed winter: its actual registration, organization and payroll remain
 * owned by the playing state. */
import type {USGameState,USPlayingState} from './state';
import type {USQOClassification} from './amateur-rules';
export type USMarketContext=Extract<USGameState,{phase:'offseason'}>&{
 playing?:USPlayingState;
 marketClassifications?:Record<string,USQOClassification>;
};
