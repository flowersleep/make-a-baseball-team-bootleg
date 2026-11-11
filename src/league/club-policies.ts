import {k} from '../i18n';
import {clubContentEnabled} from '../content/flags';
import {POLICIES,POLICY_SWAP_TRUST} from '../content/systems/systems';
import {validPolicies} from './club-policy-effects';
import {viewCampus} from './club-campus';
import type {LeagueState} from './state';
export function policyProblem(s:LeagueState,ids:string[]):'invalid'|'winter'|'needs'|null{
 const u=s.user;if(!clubContentEnabled()||!u||!validPolicies(ids))return 'invalid';
 if((u.policies??[]).length===ids.length&&ids.every(id=>u.policies?.includes(id)))return null;
 if(s.phase!=='offseason'&&(u.independent||u.policySwapYear===s.year||(u.trust??50)<POLICY_SWAP_TRUST))return 'winter';
 const year=s.phase==='offseason'?s.year+1:s.year;
 for(const id of ids){const p=POLICIES.find(p=>p.id===id)!;if(p.needs?.equipment&&!u.equipment?.includes(p.needs.equipment))return 'needs';
  if(p.needs?.building&&!viewCampus(s).placements.some(b=>b.building===p.needs!.building&&b.readyIn<=year))return 'needs';}
 return null;
}
export function choosePolicies(s:LeagueState,ids:string[]):void{
 const problem=policyProblem(s,ids);if(problem)throw Error(k(`port.content.operations.policy.${problem}`));
 const u=s.user!,same=(u.policies??[]).length===ids.length&&ids.every(id=>u.policies?.includes(id));if(same)return;
 if(s.phase!=='offseason'){u.trust=(u.trust??50)-POLICY_SWAP_TRUST;u.policySwapYear=s.year;}
 u.policies=[...ids];
}
