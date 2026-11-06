import countries from './data/birth-countries-2026.json';
import foreignLabels from '../../i18n/names/foreign-name-labels.json';
import koreanLabels from '../../i18n/names/korean-name-labels.json';
import suffixes from './data/name-suffixes.json';
import { rng } from '../../draftroom';
import { foreignName,type Pool } from '../../league/foreign';
import type { Player } from '../../model/types';
import { USRuleError,type LocalizedName } from './types';
type Row=[string,string,string];
type CountryRow=[string,number,Pool|'korean',string,string,string];
export interface USIdentity {names:LocalizedName;birthCountry:string;countryNames:LocalizedName;source:'fictional';amateurBiographyAvailable:false}
const rows=countries.rows as CountryRow[];
const total=rows.reduce((n,r)=>n+r[1],0);
const localized=(r:Row):LocalizedName=>({ko:r[0],en:r[1],ja:r[2]});
const fromParts=(parts:Row[],east:boolean):LocalizedName=>({ko:parts.map(r=>r[0]).join(east?'':' '),en:parts.map(r=>r[1]).join(' '),ja:parts.map(r=>r[2]).join('・')});

/** Name and birthplace streams never share the ability RNG. Persist this identity once; locale changes do not draw again. */
export function createUSIdentity(seed:string,id:string):USIdentity {
 if(!seed||!id||total!==948)throw new USRuleError('roster');
 const draw=rng(`${seed}|us-birth-country-v1|${id}`)()*total;
 let threshold=0;const country=rows.find(row=>(threshold+=row[1])>draw)!;
 const [code,,pool,ko,en,ja]=country,r=rng(`${seed}|us-person-name-v1|${id}`);
 let names:LocalizedName;
 if(pool==='korean'){
  const family=koreanLabels.surnames[Math.floor(r()*koreanLabels.surnames.length)]! as Row;
  const given=koreanLabels.givenNames[Math.floor(r()*koreanLabels.givenNames.length)]! as Row;
  names=fromParts([family,given],true);
 }else{
  const canonical=foreignName(pool,r),labels=foreignLabels[pool] as {given:Row[];family:Row[]};
  if(pool==='taiwan'){
   const family=[...labels.family].sort((a,b)=>b[0].length-a[0].length).find(row=>canonical.startsWith(row[0]));
   const given=labels.given.find(row=>row[0]===canonical.slice(family?.[0].length??0));
   if(!family||!given)throw new USRuleError('roster');
   names=fromParts([family,given],true);
  }else{
   const parts=canonical.split(' ').map(part=>(suffixes as Row[]).find(row=>row[0]===part)??labels.given.find(row=>row[0]===part)??labels.family.find(row=>row[0]===part));
   if(parts.some(row=>!row))throw new USRuleError('roster');
   names=fromParts(parts as Row[],false);
  }
 }
 return {names,birthCountry:code,countryNames:localized([ko,en,ja]),source:'fictional',amateurBiographyAvailable:false};
}

/** Remove incompatible Korean biography from the shared core; American player UI uses identity and recorded pro seasons.
 * The zero amateur row is a compatibility sentinel only, never an invented school result. */
export function applyUSIdentity(player:Player,identity:USIdentity):void {
 player.name=identity.names.ko;player.birthplace=identity.countryNames.ko;
 player.education={qualification:'',school:'',schoolTier:'',region:'',pathText:'',history:[]};
 player.amateur={...player.amateur,awards:[],intent:null,record:{kind:player.amateur.record.kind,games:0}};
 player.origin={kind:'draftClass',draftYear:player.origin.draftYear,sourceId:player.origin.sourceId,pathway:'',entryCategory:''};
 player.service={creditedSeasons:0,carriedDays:0,military:'exempt'};
}
