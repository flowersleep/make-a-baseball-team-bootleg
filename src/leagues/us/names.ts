import locationsData from './data/locations.json';
import nicknamesData from './data/nicknames.json';
import { rng } from '../../draftroom';
import type { LocalizedName, USClub } from './types';
import { USRuleError } from './types';
import { validateClubs } from './schedule';

type CityRow = [string, USClub['league'], USClub['division'], string, string, string, number?];
/** 2026 location labels only. Team brands, logos, uniforms and park sponsors are not included. */
const CITIES = locationsData as CityRow[];
const NICKNAMES = nicknamesData as [string,string,string][];
// Known exact collisions outside baseball, verified against the clubs' official websites.
// A limited collision filter, not a claim of worldwide trademark clearance.
const EXISTING_COMBINATIONS=new Set(['Atlanta Falcons','Los Angeles Sparks','Chicago Wolves']);
export interface NamedUSClub extends USClub { city: LocalizedName; names: LocalizedName; legacyDisplayId?: string }
export interface ExpansionLocation extends USClub { city: LocalizedName; userName?: string }

/** Call once when founding; persist the returned names rather than recomputing on load. */
export function createUSClubNames(seed: string, expansion: [ExpansionLocation,ExpansionLocation]): NamedUSClub[] {
  if(!seed)throw new USRuleError('clubs');
  const clubs: (USClub & {city:LocalizedName;legacyDisplayId?:string;userName?:string})[] = CITIES.map(([id,league,division,ko,en,ja,old])=>({id:'us:'+id,league,division,city:{ko,en,ja},...(old===undefined?{}:{legacyDisplayId:`overseas:mlb:${old}`})}));
  clubs.push(...expansion);
  validateClubs(clubs);
  for(const c of clubs) for(const value of Object.values(c.city)) if(!value.trim()||value.length>80||/[\u0000-\u001f\u007f]/.test(value)) throw new USRuleError('clubs');
  if(clubs.some(c=>c.userName!==undefined&&(!c.userName.trim()||c.userName.length>80||/[\u0000-\u001f\u007f]/.test(c.userName))))throw new USRuleError('clubs');
  const names=[...NICKNAMES],r=rng(seed+'|us-club-names-v1');
  for(let i=names.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[names[i],names[j]]=[names[j]!,names[i]!];}
  const conflicts=(club:typeof clubs[number],nickname:typeof names[number])=>!club.userName&&EXISTING_COMBINATIONS.has(`${club.city.en} ${nickname[1]}`);
  for(let i=0;i<clubs.length;i++)if(conflicts(clubs[i]!,names[i]!)){
    const j=names.findIndex((n,j)=>j!==i&&!conflicts(clubs[i]!,n)&&!conflicts(clubs[j]!,names[i]!));
    if(j<0)throw new USRuleError('clubs');
    [names[i],names[j]]=[names[j]!,names[i]!];
  }
  return clubs.map((club,i)=>{
    const [ko,en,ja]=names[i]!;
    const names3=club.userName?{ko:club.userName.trim(),en:club.userName.trim(),ja:club.userName.trim()}:{ko:`${club.city.ko} ${ko}`,en:`${club.city.en} ${en}`,ja:`${club.city.ja}・${ja}`};
    const {userName:_,...identity}=club;
    return {...identity,city:{...club.city},names:names3};
  });
}
