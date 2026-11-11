import type {City} from './cities';
import {NPB_CLUBS,npbParkName} from '../rules/profiles/npb-clubs';
import {MLB_CLUBS,mlbParkName} from '../rules/profiles/mlb-clubs';
import {k} from '../i18n';

/** Existing club locations retain their profile's neutral stadium and founding market model.
 * These are game inputs, not newly asserted population or market statistics. */
export function careerCity(id:string, league:string, template:City|undefined):City|undefined {
  if(!template)return;
  const clubs=league==='npb'?NPB_CLUBS:league==='mlb'?MLB_CLUBS:[];
  const alias:Record<string,string>={sendai:'npb-p04',sapporo:'npb-p06',losAngeles:'mlb-lan'};
  const club=clubs.find(c=>c.id===(alias[id]??id.replace(/^club:/,'')));
  if(club){
    const name=id==='sapporo'?k('port.content.scenario.city.sapporo'):club.city.ko;
    const stadium=league==='npb'?npbParkName(club as typeof NPB_CLUBS[number]):mlbParkName(club as typeof MLB_CLUBS[number]);
    return {...template,id,name,province:name,stadium:{name:stadium,seats:35_000,real:false}};
  }
  if(id==='montreal'&&league==='mlb')return {...template,id,name:k('port.content.scenario.city.montreal'),province:k('port.content.scenario.city.montreal'),stadium:{...template.stadium,name:k('port.content.scenario.city.montrealPark')}};
}
