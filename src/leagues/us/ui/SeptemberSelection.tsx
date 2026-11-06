import {useState} from 'preact/hooks';
import {getLocale,t} from '../../../i18n';
import {currentValue} from '../../../league/players';
import type {USPlayingState} from '../state';
import {needsUSSeptemberSelection,previewUSSeptemberSelection} from '../september-selection';
export function USSeptemberSelectionView({state:s,busy,onSelect}:{state:USPlayingState;busy:boolean;onSelect:(id:string)=>void}){
 const [id,setId]=useState('');if(!needsUSSeptemberSelection(s,s.userClub))return null;
 const locale=getLocale(),candidates=s.personnel.rights[s.userClub]!.filter(p=>!s.personnel.reserve40[s.userClub]!.includes(p)).sort((a,b)=>currentValue(s.personnel.players[b]!)-currentValue(s.personnel.players[a]!)||a.localeCompare(b,'en'));
 let legal=false;if(id&&candidates.includes(id))try{previewUSSeptemberSelection(s,s.userClub,id);legal=true;}catch{}
 return <section class="us-expansion"><h3>{t('port.us.september.title')}</h3><p>{t('port.us.september.help')}</p><div class="actions us-expansion-filters"><label>{t('port.us.september.choose')} <select value={id} disabled={busy} onChange={e=>setId(e.currentTarget.value)}><option value="">{t('port.us.september.choose')}</option>{candidates.map(p=><option key={p} value={p}>{s.personnel.identities[p]?.names[locale]??p} · {currentValue(s.personnel.players[p]!)}</option>)}</select></label><button class="primary" type="button" disabled={busy||!legal} onClick={()=>onSelect(id)}>{t('port.us.september.submit')}</button></div>{id&&<p role="status">{t(legal?'port.us.september.legal':'port.us.september.blocked')}</p>}</section>;
}
