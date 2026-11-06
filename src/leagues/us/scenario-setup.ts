/** Original calendar presets, separate from the frozen US rules season. */
import {SCENARIOS} from '../../league/scenarios';
import {USUAL_START} from '../../league/era';
import {isFinancialScenario} from '../../league/financial-scenario-rules';
import type {USScenario} from './state';
export const availableUSScenario=(id:USScenario)=>id==='sandbox'||id==='past'||isFinancialScenario(id);
export function defaultUSScenarioYear(id:USScenario):number {
 return USUAL_START+(SCENARIOS.find(s=>s.id===id)?.era??0);
}
