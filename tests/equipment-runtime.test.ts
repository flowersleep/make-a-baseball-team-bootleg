import { afterEach, expect, it, vi } from 'vitest';
const gate=vi.hoisted(()=>({enabled:true}));
vi.mock('../src/content/flags',()=>({clubContentEnabled:()=>gate.enabled}));
import { equipmentAnalysts, equipmentEffect, equipmentMaintenance, equipmentProblem, installEquipment, validEquipment } from '../src/league/club-equipment';
import { contentMoney } from '../src/content/money';
import { EQUIPMENT } from '../src/content/data/equipment';
import { profileMonthlyFixedCash } from '../src/league/profile-cash-calendar';
import { registerProfileForTest } from '../src/rules/profile';
import { MLB_PROFILE } from '../src/rules/profiles/mlb';
import { NPB_PROFILE } from '../src/rules/profiles/npb';
import { setEra,withEra } from '../src/league/era';
import type { LeagueState } from '../src/league/state';
const state=()=>({year:2030,phase:'offseason',offseason:{year:2030},user:{teamId:'u',fund:1e8,ledger:[],settings:{difficulty:'normal'},facilities:{analytics:1}},clubs:{}} as unknown as LeagueState);
afterEach(()=>{gate.enabled=true;setEra(null);});
it('has no effect or saved defaults while disabled',()=>{
 const s=state(),before=JSON.stringify(s);gate.enabled=false;
 expect(equipmentEffect(s,'newPitch.success')).toBe(0);expect(equipmentMaintenance(s)).toBe(0);
 expect(equipmentProblem(s,'portableTracker')).toBe('disabled');expect(()=>installEquipment(s,'portableTracker')).toThrow();
 expect(JSON.stringify(s)).toBe(before);
});
it('charges once, opens tiers together, and respects analyst capacity',()=>{
 const s=state();expect(equipmentAnalysts(s)).toBe(6);
 expect(equipmentProblem(s,'parkRadar')).toBe('needs');
 for(const id of ['portableTracker','batSensor','parkRadar','highSpeedCam','showcaseKit'])installEquipment(s,id);
 for(const id of ['opticalTracking','motionCapture','globalFeed'])expect(equipmentProblem(s,id)).toBeNull();
 for(const id of ['opticalTracking','motionCapture','globalFeed'])installEquipment(s,id);
 expect(equipmentProblem(s,'platform')).toBe('staff');s.user!.facilities!.analytics=2;installEquipment(s,'platform');
 expect(s.user!.fund).toBe(1e8-EQUIPMENT.reduce((n,e)=>n+contentMoney(e.cost),0));
 expect(equipmentMaintenance(s)).toBe(EQUIPMENT.reduce((n,e)=>n+contentMoney(e.upkeep),0));
 const before=JSON.stringify(s);expect(()=>installEquipment(s,'portableTracker')).toThrow();expect(JSON.stringify(s)).toBe(before);
 expect(equipmentEffect(s,'newPitch.success')).toBe(8);expect(equipmentEffect(s,'newPitch.success','ai')).toBe(0);
 expect(equipmentEffect(structuredClone(s),'newPitch.success')).toBe(8);
 expect(validEquipment(s.user!.equipment)).toBe(true);
});
it.each(['kbo','npb','mlb'] as const)('charges the profile currency for %s',league=>{
 const restore=league==='kbo'?()=>{}:registerProfileForTest(league==='npb'?NPB_PROFILE:MLB_PROFILE);
 try{withEra({league,era:0},()=>{const s=state();installEquipment(s,'portableTracker');expect(s.user!.ledger[0]!.amount).toBe(-contentMoney(30000));});}finally{restore();}
});
it('rejects purchases outside winter, missing funds, duplicates and unknown saved hardware',()=>{
 const s=state();s.phase='regular';expect(equipmentProblem(s,'portableTracker')).toBe('winter');s.phase='offseason';s.user!.fund=0;
 expect(equipmentProblem(s,'portableTracker')).toBe('cash');expect(s.user!.equipment).toBeUndefined();
 expect(validEquipment(undefined)).toBe(true);expect(validEquipment(['fake'])).toBe(false);
 expect(validEquipment(['portableTracker','portableTracker'])).toBe(false);expect(validEquipment(['platform'])).toBe(false);
});
it('uses C-month for equipment upkeep without an extra support payment',()=>{
 const restore=registerProfileForTest(MLB_PROFILE);setEra({league:'mlb'});
 try{const plan={plan:'standard' as const,phase:'major' as const,content:{maintenance:0,training:0,sponsorShare:0,merchShare:0,equipment:123.456}};
  let paid=0;for(let month=1;month<=12;month++){
   const date=new Date(Date.UTC(2026,month,0)).toISOString().slice(0,10),row=profileMonthlyFixedCash(date,plan);
   paid+=row['equipment-maintenance']??0;expect(row.support).toBe(profileMonthlyFixedCash(date,{plan:'standard',phase:'major'}).support);
  }expect(paid).toBe(12345600);
 }finally{restore();}
});
