/** Shared original FA valuation. Keep the random stream position unchanged for
 * later CPU interest draws; QO-A consumes the same quote without changing a market. */
import {rng} from '../../draftroom';
import type {Player} from '../../model/types';
import {ageIn} from '../../league/players';
import {traitsOf} from '../../league/traits';
import {FA} from '../../league/tuning';
import {marketSalary} from './economy';
import {initialVeteranYears} from './initial-contracts';
import type {USFAOffer} from './free-agency';
const lerp=([a,b]:readonly[number,number],t:number)=>a+(b-a)*t;
export function quoteUSFAPlayer(seed:string,year:number,p:Player){
 const random=rng(`${seed}|us-fa-talk|${year}|${p.id}`),price:USFAOffer={annualUSD:marketSalary(p.scouting.current),years:initialVeteranYears(ageIn(p,year)),bonusUSD:0,noTrade:false};
 const war=p.career.filter(c=>!c.level).slice(-3).reduce((out,c,i,rows)=>out+c.war*(i+1)/(rows.length*(rows.length+1)/2),0);
 const ask=(price.annualUSD*price.years+price.bonusUSD*FA.value.bonus)*(lerp(FA.greed,random())+(war>=4?0.04:0));
 return {price,ask,floor:ask*FA.floorStart,loyalty:lerp(FA.loyalty,(random()+traitsOf(p).loyalty/100)/2),patience:Math.round(lerp(FA.patience,random())),war,random};
}
