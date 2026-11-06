import {getLocale,t} from '../../../i18n';
import type {USPersonnel} from '../personnel';
import type {USOpeningRosterPlan} from '../opening-roster-plan';
import {usOpeningSelectionProblem} from '../opening-selection';
export function USMajorRosterPicker({personnel:p,reserve,plan,ids,locked,onChange}:{personnel:USPersonnel;reserve:readonly string[];plan:USOpeningRosterPlan;ids:string[];locked:boolean;onChange:(ids:string[])=>void}){
 const locale=getLocale(),limit=plan.activeSize??26,problem=usOpeningSelectionProblem(ids,reserve,p.players,limit),name=(id:string)=>p.identities[id]?.names[locale]??id;
 return <><p>{t('port.us.arrival.count',{count:ids.length,limit})}</p><div class="table-wrap"><table><thead><tr><th>{t('port.us.opening.active')}</th><th>{t('port.us.expansion.player')}</th><th>{t('port.us.amateur.current')}</th><th>{t('port.us.opening.assignment')}</th></tr></thead><tbody>{reserve.map(id=>{const a=plan.actions.find(a=>a.id===id);return <tr key={id}><td><input type="checkbox" aria-label={t('port.us.opening.select',{name:name(id)})} checked={ids.includes(id)} disabled={locked||ids.length>=limit&&!ids.includes(id)} onChange={e=>onChange(e.currentTarget.checked?[...ids,id]:ids.filter(p=>p!==id))}/></td><td>{name(id)} · {p.players[id]!.position??p.players[id]!.role}</td><td>{p.players[id]!.scouting.current}</td><td>{a?.level==='MLB'?t('port.us.opening.active'):a?.level} · {a?t(`port.us.opening.requires.${a.requires}`):''}</td></tr>})}</tbody></table></div>
 {problem&&<p role="status">{problem==='count'?t('port.us.arrival.selectionCount',{limit}):problem==='pitchers'?t('port.us.arrival.selectionPitchers',{limit:limit===28?14:13}):t('port.us.opening.selection.catcher')}</p>}</>;
}
