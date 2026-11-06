import reference from './data/draft-slots-2026.json';
import {USRuleError} from './types';
/** User-approved DS1. Only numeric reference slots are reused; the game's own final draft
 * order decides ownership, compensation and penalties. Rounds11-20 have no assigned slot. */
export function usAmateurSlotUSD(overall:number,round:number):number {
 if(!Number.isSafeInteger(overall)||overall<1||!Number.isSafeInteger(round)||round<1||round>20)throw new USRuleError('draftState');
 return round>10?0:reference.slots[Math.min(overall,reference.slots.length)-1]!;
}
