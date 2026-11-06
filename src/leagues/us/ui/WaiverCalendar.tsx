import {useState,useEffect} from 'preact/hooks';
import {t} from '../../../i18n';
import {defaultUSWaiverCalendar,validateUSWaiverCalendar,type USWaiverCalendar} from '../waiver-calendar';
export function USWaiverCalendarSettings({value,busy,onSave}:{value?:USWaiverCalendar;busy:boolean;onSave:(c:USWaiverCalendar)=>void}){
 const saved=(value??defaultUSWaiverCalendar()).holidays.join(', '),[text,setText]=useState(saved),[invalid,setInvalid]=useState(false);
 useEffect(()=>{setText(saved);setInvalid(false)},[saved]);
 const save=(e:Event)=>{
  e.preventDefault();const c={...defaultUSWaiverCalendar(),holidays:text.split(',').map(s=>s.trim()).filter(Boolean)};
  try{validateUSWaiverCalendar(c);setInvalid(false);onSave(c)}catch{setInvalid(true)}
 };
 return <details class="us-expansion"><summary>{t('port.us.waiver.calendar')}</summary><p>{t('port.us.waiver.calendarHelp')}</p><form onSubmit={save}><label>{t('port.us.waiver.holidays')}<input value={text} disabled={busy} onInput={e=>setText(e.currentTarget.value)} aria-invalid={invalid}/></label><button type="submit" disabled={busy}>{t('port.us.waiver.apply')}</button>{invalid&&<p role="alert">{t('port.us.waiver.invalid')}</p>}</form></details>;
}
