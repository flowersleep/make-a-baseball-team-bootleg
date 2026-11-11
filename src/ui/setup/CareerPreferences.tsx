import {t,displayText} from '../../i18n';
import {DIFFICULTY_LABEL,DIFFICULTY_NOTE} from '../Settings';
import type {FoundingForm} from '../NewGame';
/** Reuses the same management choices for an appointment as for a new club. */
export function CareerPreferences({form:f,busy}:{form:FoundingForm;busy:boolean}) {
  return <section class="bento-panel career-preferences">
    <h3>{t('ui.next.newGame.text.e8ee93fa')}</h3>
    <div class="segmented" role="group" aria-label={t('ui.next.newGame.text.e8ee93fa')}>
      {(['easy','normal','hard'] as const).map(id=><button type="button" disabled={busy} aria-pressed={f.difficulty===id} title={displayText(DIFFICULTY_NOTE[id])} onClick={()=>f.setDifficulty(id)}>{displayText(DIFFICULTY_LABEL[id])}</button>)}
    </div>
    <label class="switch"><input type="checkbox" role="switch" disabled={busy} checked={f.firing} onChange={e=>f.setFiring(e.currentTarget.checked)}/><span>{t('ui.next.newGame.text.5836da78')}</span></label>
  </section>;
}
