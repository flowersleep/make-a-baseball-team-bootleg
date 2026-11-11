import { k } from '../i18n';
import { clubContentEnabled } from '../content/flags';
import { contentMoney } from '../content/money';
import { EQUIPMENT, analystsFor, equipmentDef, installProblem, type Equipment } from '../content/data/equipment';
import { facilityLevel } from './facilities';
import { staffRating } from './staff';
import { playsHistory } from './era';
import { payProfileUserExpense, profileUserSpendingCash } from './profile-user-payment';
import type { LeagueState } from './state';

export type EquipmentEffect = keyof NonNullable<Equipment['effects']>;
const cache = new WeakMap<string[],Partial<Record<EquipmentEffect,number>>>();
export const installedEquipment = (s:LeagueState):readonly string[] => clubContentEnabled() ? s.user?.equipment ?? [] : [];
export function equipmentEffect(s:LeagueState,key:EquipmentEffect,teamId=s.user?.teamId):number {
  const owned=clubContentEnabled() && teamId===s.user?.teamId ? s.user?.equipment : undefined;
  if(!owned?.length) return 0;
  let all=cache.get(owned);
  if(!all) {
    all={};for(const id of owned) for(const [key,n] of Object.entries(equipmentDef(id).effects??{})) all[key as EquipmentEffect]=(all[key as EquipmentEffect]??0)+n;
    cache.set(owned,all);
  }
  return all[key]??0;
}
export function equipmentAnalysts(s:LeagueState):number {
  return s.user ? analystsFor(facilityLevel(s,'analytics'),staffRating(s,s.user.teamId,'analytics')) : 0;
}
export function equipmentProblem(s:LeagueState,id:string):string|null {
  if(!clubContentEnabled() || !s.user || !EQUIPMENT.some(e=>e.id===id)) return 'disabled';
  if(s.phase!=='offseason') return 'winter';
  const problem=installProblem(s.user.equipment??[],id,equipmentAnalysts(s),playsHistory()?{season:s.offseason?.year??s.year}:undefined);
  if(problem) return problem;
  return contentMoney(equipmentDef(id).cost)>profileUserSpendingCash(s)?'cash':null;
}
export function equipmentReason(problem:string):string {
  if(problem==='cash')return k('port.content.campus.blockCash');
  if(problem==='winter')return k('port.content.campus.blockWinter');
  if(problem==='era')return k('port.content.campus.blockEra');
  if(problem==='staff')return k('port.content.equipment.ui.staffNeeded');
  if(problem==='owned')return k('port.content.equipment.ui.installed');
  return k('port.content.equipment.ui.prerequisites');
}
export function installEquipment(s:LeagueState,id:string):void {
  const problem=equipmentProblem(s,id);if(problem)throw Error(equipmentReason(problem));
  const u=s.user!,e=equipmentDef(id),cost=contentMoney(e.cost),year=s.offseason?.year??s.year;
  const label=k('port.content.equipment.ui.ledger',{name:e.label});
  if(!payProfileUserExpense(s,cost,'equipment',`equipment:${id}`))u.fund-=cost;
  u.ledger.push({year,label,amount:-cost,capital:true});u.equipment=[...u.equipment??[],id];
  (u.log??=[]).push({year,text:label});
}
export function equipmentMaintenance(s:LeagueState,teamId=s.user?.teamId):number {
  if(!clubContentEnabled() || teamId!==s.user?.teamId)return 0;
  return (s.user?.equipment??[]).reduce((n,id)=>n+contentMoney(equipmentDef(id).upkeep),0);
}
export function validEquipment(value:unknown):boolean {
  return value===undefined || Array.isArray(value)&&value.length<=EQUIPMENT.length&&
    new Set(value).size===value.length&&value.every(id=>typeof id==='string'&&EQUIPMENT.some(e=>e.id===id))&&value.every(id=>equipmentDef(id).needs.every(n=>value.includes(n)));
}
