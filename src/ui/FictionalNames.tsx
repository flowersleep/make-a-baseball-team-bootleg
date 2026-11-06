import { useState } from 'preact/hooks';
import { FICTIONAL_CATALOG, fictionalNameSettings, saveFictionalNames, type FictionalLabel } from '../presentation/fictional-labels';

const GROUPS: [string, string][] = [['league', '리그'], ['tournament', '국제대회'], ['domestic', '국내 구단'], ['mlb', '북미 구단'], ['npb', '일본 구단'], ['cpbl', '대만 구단'], ['abl', '호주 구단']];
const FIELDS: Record<string, string> = { name: '구단명', short: '약칭', company: '모기업', stadium: '구장' };
/** Presentation preferences live with the desktop profile and apply to both old and new saves. */
export function FictionalNames({ busy }: { busy: boolean }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(FICTIONAL_CATALOG.map(row => [row.id, fictionalNameSettings()[row.id] ?? row.defaults.ko])));
  const [message, setMessage] = useState('');
  const edit = (row: FictionalLabel) => (
    <label key={row.id}>
      {row.group === 'domestic' ? `${FICTIONAL_CATALOG.find(x => x.clubId === row.clubId && x.field === 'name')!.defaults.ko} · ${FIELDS[row.field]}` : row.group === 'league' || row.group === 'tournament' ? row.defaults.ko : `${GROUPS.find(([id]) => id === row.group)![1]} ${Number(row.id.split(':').at(-1)) + 1}`}
      <input data-fictional-label={row.id} value={draft[row.id] ?? row.defaults.ko} maxLength={80} disabled={busy} onInput={event => setDraft(old => ({ ...old, [row.id]: event.currentTarget.value }))} />
    </label>
  );
  const apply = () => {
    try { saveFictionalNames(draft); setMessage('표시 명칭을 저장했습니다. 새 게임과 기존 저장에 함께 적용됩니다.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  };
  return (
    <section class="fictional-names">
      <h3>리그·대회·구단 표시 명칭</h3>
      <p class="muted">리그·국제대회·구단의 이름을 원하는 이름으로 바꿀 수 있습니다. 경기 기록과 진행 상황은 유지됩니다.</p>
      {GROUPS.map(([group, label]) => <details key={group}><summary>{label}</summary><div class="form-grid">{FICTIONAL_CATALOG.filter(row => row.group === group).map(edit)}</div></details>)}
      {message && <p class="notice" role="status">{message}</p>}
      <div class="row-actions">
        <button type="button" class="primary" disabled={busy} onClick={apply}>표시 명칭 저장</button>
        <button type="button" disabled={busy} onClick={() => { setDraft(Object.fromEntries(FICTIONAL_CATALOG.map(row => [row.id, row.defaults.ko]))); setMessage('기본 명칭을 선택했습니다. 저장하면 적용됩니다.'); }}>기본 명칭 선택</button>
      </div>
    </section>
  );
}
