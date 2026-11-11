import {t} from '../i18n';
import { useState } from 'preact/hooks';
import { FICTIONAL_CATALOG, MLB_FICTIONAL_CATALOG, fictionalNameSettings, saveFictionalNames, type FictionalLabel } from '../presentation/fictional-labels';
import type { OverseasClub } from '../league/overseas-clubs';
import { getLocale, getDisplayLocale } from '../i18n';
import { mlbSelectionText } from './mlb-selection';
import { selectionText } from './profile-selection';
import messages from '../i18n/profiles/npb-name-settings.json';

const GROUPS: [string, string][] = [['league', '리그'], ['tournament', '국제대회'], ['domestic', '국내 구단'], ['mlb', '북미 구단'], ['npb', '일본 구단'], ['cpbl', '대만 구단'], ['abl', '호주 구단']];
const FIELDS: Record<string, string> = { name: '구단명', short: '약칭', company: '모기업', stadium: '구장' };
/** Presentation preferences live with the desktop profile and apply to both old and new saves. */
export function FictionalNames({ busy, overseasClubs = [], sharedMlb = false }: { busy: boolean; overseasClubs?: readonly OverseasClub[]; sharedMlb?: boolean }) {
  const profile = sharedMlb || overseasClubs.length > 0, locale = profile ? getLocale() : 'ko';
  const text = (key: keyof typeof messages) => messages[key][getDisplayLocale()];
  const groupLabel = (id: string) => id in messages ? text(id as keyof typeof messages) : id;
  const rows = sharedMlb ? [...FICTIONAL_CATALOG.filter((row) => row.group !== 'mlb'), ...MLB_FICTIONAL_CATALOG] : FICTIONAL_CATALOG;
  const additional = overseasClubs.filter((club) => !club.legacyDisplayId).map((club) => ({id:`overseas:${club.id}`, names:club.names}));
  const initial = () => ({...fictionalNameSettings(), ...Object.fromEntries(rows.map(row => [row.id, fictionalNameSettings()[row.id] ?? row.defaults[locale]])), ...Object.fromEntries(additional.map(row => [row.id, fictionalNameSettings()[row.id] ?? row.names[locale]]))});
  const [draft, setDraft] = useState<Record<string, string>>(initial);
  const [message, setMessage] = useState('');
  const edit = (row: FictionalLabel) => (
    <label key={row.id}>
      {row.group === 'mlb-profile' ? `${MLB_FICTIONAL_CATALOG.find((entry) => entry.clubId === row.clubId && entry.field === 'name')!.defaults[locale]} · ${groupLabel(row.field)}` : row.group === 'domestic' ? `${FICTIONAL_CATALOG.find(x => x.clubId === row.clubId && x.field === 'name')!.defaults[locale]} · ${profile ? groupLabel(row.field) : FIELDS[row.field]}` : row.group === 'league' || row.group === 'tournament' || row.group === 'scenario' ? row.defaults[locale] : `${profile ? groupLabel(row.group) : GROUPS.find(([id]) => id === row.group)![1]} ${Number(row.id.split(':').at(-1)) + 1}`}
      <input data-fictional-label={row.id} value={draft[row.id] ?? row.defaults[locale]} maxLength={80} disabled={busy} onInput={event => setDraft(old => ({ ...old, [row.id]: event.currentTarget.value }))} />
    </label>
  );
  const apply = () => {
    try { const values={...draft};for(const row of rows)if(values[row.id]===row.defaults[locale])delete values[row.id];for(const row of additional)if(values[row.id]===row.names[locale])delete values[row.id];saveFictionalNames(values); setMessage(text('saved')); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };
  return (
    <section class="fictional-names">
      <h3>{text('title')}</h3>
      <p class="muted">{text('hint')}</p>
      {GROUPS.filter(([group]) => !sharedMlb || group !== 'mlb').map(([group, label]) => <details key={group}><summary>{profile ? groupLabel(group) : label}</summary><div class="form-grid">{FICTIONAL_CATALOG.filter(row => row.group === group).map(edit)}</div></details>)}
      <details><summary>{t('port.content.start.scenario')}</summary><div class="form-grid">{FICTIONAL_CATALOG.filter(row=>row.group==='scenario').map(edit)}</div></details>
      {sharedMlb && <details><summary>{mlbSelectionText('clubSettings')}</summary><div class="form-grid">{MLB_FICTIONAL_CATALOG.map(edit)}</div></details>}
      {additional.length > 0 && <details><summary>{selectionText('overseasNames')}</summary><div class="form-grid">{additional.map(row => <label key={row.id}>{row.names[getLocale()]}<input data-fictional-label={row.id} value={draft[row.id] ?? row.names[locale]} maxLength={80} disabled={busy} onInput={event => setDraft(old => ({...old,[row.id]:event.currentTarget.value}))}/></label>)}</div></details>}
      {message && <p class="notice" role="status">{message}</p>}
      <div class="row-actions">
        <button type="button" class="primary" disabled={busy} onClick={apply}>{text('save')}</button>
        <button type="button" disabled={busy} onClick={() => { setDraft({...Object.fromEntries(rows.map(row => [row.id, row.defaults[locale]])),...Object.fromEntries(additional.map(row => [row.id,row.names[locale]]))}); setMessage(text('reset')); }}>{text('defaults')}</button>
      </div>
    </section>
  );
}
