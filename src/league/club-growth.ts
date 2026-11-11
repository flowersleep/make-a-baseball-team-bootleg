import {policyEffect} from './club-policy-effects';
import { equipmentEffect } from './club-equipment';
import type { Player } from '../model/types';
import { ageIn } from './players';
import type { LeagueState } from './state';
import { campusExtras } from './club-campus';

/** A tool-specific addition, preserving the old .29 youth total even above the new .25 ceiling. */
export function campusGrowth(s: LeagueState, p: Player, year: number, tool: string, legacy: number): number {
  const e = campusExtras(s,p.teamId ?? '',year), age = ageIn(p,year);
  const common = (e['growth.all'] ?? 0) + (age<=24 ? e['growth.young'] ?? 0 : 0) + (age<=23 ? e['growth.u23'] ?? 0 : 0);
  const specific = ['stuff','command','breaking','stamina'].includes(tool) ? e['growth.pitching'] :
    ['contact','power','eye'].includes(tool) ? e['growth.hitting'] : tool==='speed' ? e['growth.running'] : e['growth.fielding'];
  const sensor = p.plan?.focus==='swing' && ['contact','eye'].includes(tool) ? equipmentEffect(s,'drill.hitting',p.teamId??'')/100 : 0;
  const extra = common + (specific ?? 0) + sensor + (age<=24?policyEffect(s,'growth.young',p.teamId??''):0);
  return extra ? Math.min(Math.max(legacy,.25),legacy+extra) : legacy;
}
