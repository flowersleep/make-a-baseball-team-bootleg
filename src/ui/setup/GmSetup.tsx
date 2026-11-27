/* The GM's own profile before taking office (the user's request): name, age, gender and the background, each background shown with what it changes. Lives in the career setup for every start that gives
   the user a club. */
import {t} from '../../i18n';
import {GM_ORIGINS, GM_ORIGIN_ORDER, type GmProfile, type GmGender, type OriginEffect} from '../../league/gm-profile';
import {ChoiceGrid} from './ChoiceGrid';
import {MonoGlyph} from '../MonoGlyph';

const text=(key:string,vars?:Record<string,string|number>)=>t(`port.content.gm.${key}` as Parameters<typeof t>[0],vars as never);
const pct=(x:number)=>`${x>1?'+':''}${Math.round((x-1)*100)}%`;

/** The effects worth showing for one background, as short chips. */
function effects(e:OriginEffect):{label:string;value:string;good:boolean}[]{
  const out:{label:string;value:string;good:boolean}[]=[];
  if(e.trust)out.push({label:text('fx.trust'),value:`${e.trust>0?'+':''}${e.trust}`,good:e.trust>0});
  if(e.industry)out.push({label:text('fx.industry'),value:`${e.industry>0?'+':''}${e.industry}`,good:e.industry>0});
  if(e.fund!==1)out.push({label:text('fx.fund'),value:pct(e.fund),good:e.fund>1});
  if(e.payroll!==1)out.push({label:text('fx.payroll'),value:pct(e.payroll),good:e.payroll>1});
  if(e.support!==1)out.push({label:text('fx.support'),value:pct(e.support),good:e.support>1});
  if(e.equipment?.length)out.push({label:text('fx.equipment'),value:e.equipment.map(id=>t(`port.content.equipment.${id}` as Parameters<typeof t>[0])).join(', '),good:true});
  return out;
}

export function GmAvatar({gm,size=72}:{gm:GmProfile;size?:number}){
  const initials=(gm.name.trim()||text('defaultName')).slice(0,2);
  return <span class="gm-avatar gm-initials" style={{width:size,height:size}} aria-hidden="true">{initials}</span>;
}

export function GmSetup({gm,onChange,disabled}:{gm:GmProfile;onChange:(gm:GmProfile)=>void;disabled:boolean}){
  const set=(patch:Partial<GmProfile>)=>onChange({...gm,...patch});
  const setGender=(gender:GmGender)=>set({gender});
  const fx=GM_ORIGINS[gm.origin];
  return <section class="bento-panel gm-setup" aria-labelledby="gm-setup-title">
    <header class="section-heading"><h3 id="gm-setup-title">{text('heading')}</h3><p class="muted">{text('intro')}</p></header>
    <div class="gm-identity">
      <GmAvatar gm={gm} size={112}/>
      <div class="gm-fields">
        <label>{text('name')}<input type="text" maxLength={20} value={gm.name} placeholder={text('defaultName')} disabled={disabled} onInput={e=>set({name:e.currentTarget.value})}/></label>
        <label>{text('age')}<input type="number" min={25} max={75} value={gm.age} disabled={disabled}
          onChange={e=>{const v=Math.round(Number(e.currentTarget.value));set({age:Number.isFinite(v)?Math.max(25,Math.min(75,v)):40});}}/></label>
        <fieldset class="gm-gender" disabled={disabled}><legend>{text('gender')}</legend>
          {(['male','female'] as const).map(g=><label><input type="radio" name="gm-gender" checked={gm.gender===g} onChange={()=>setGender(g)}/>{text(g)}</label>)}
        </fieldset>
      </div>
    </div>
    <h4 class="gm-origin-heading">{text('origin')}</h4>
    <ChoiceGrid label={text('origin')} value={gm.origin} disabled={disabled} onChange={origin=>set({origin})}
      options={GM_ORIGIN_ORDER.map(id=>({id,title:<span class="gm-origin-title"><MonoGlyph name={GLYPH[id]??'dot'}/>{text(`origin.${id}`)}</span>,description:text(`origin.${id}.note`),
        detail:<span class="gm-fx">{effects(GM_ORIGINS[id]).map(e=><span class={e.good?'up':'down'}>{e.label} {e.value}</span>)}</span>}))}/>
    {fx.hardcore&&<p class="notice gm-hardcore" role="note">{text('hardcore')}</p>}
  </section>;
}

const GLYPH:Record<string,string>={player:'bat',scout:'binoculars',analyst:'report',parentFront:'office',executive:'briefcase',investor:'coin',economist:'chart',heir:'crown',ordinary:'person'};
