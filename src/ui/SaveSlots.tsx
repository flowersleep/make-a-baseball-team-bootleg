import { profileOf } from '../rules/profile';
import { useEffect, useRef, useState } from 'preact/hooks';
import { listNamedSaves, type NamedSaveSummary } from '../save/slots';
import type { SaveStore } from '../save/store';
import { useFocusTrap } from './modal';
import { getLocale, t } from '../i18n/index';
import './save-slots.css';

export type SaveSlotMode = 'save' | 'load';

interface Props {
  store: SaveStore;
  mode: SaveSlotMode;
  defaultName?: string;
  canSave: boolean;
  saveBeforeNewGame?: boolean;
  onSave: (name: string, slot?: string) => Promise<void>;
  onLoad: (slot: string) => Promise<void>;
  onClose: () => void;
}

const savedWhen = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? t('port.save.timeUnknown') : date.toLocaleString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[getLocale()], { dateStyle: 'medium', timeStyle: 'short' });
};

/** Keep actionable game copy separate from native IPC diagnostics, without hiding the original cause. */
function describeProblem(raw: string): { summary: string; detail: string | null } {
  const damaged = raw.match(/SAVE_CORRUPT:\s*([\s\S]+)/)?.[1];
  if (damaged) return { summary: t('port.save.corrupt'), detail: raw };
  if (/\b(?:EPERM|EACCES)\b/.test(raw)) return { summary: '저장 폴더의 접근 권한과 다른 프로그램의 파일 사용 여부를 확인한 뒤 다시 시도해 주세요.', detail: raw };
  if (/\bENOSPC\b/.test(raw)) return { summary: '저장 장치의 여유 공간을 확보한 뒤 다시 시도해 주세요.', detail: raw };
  if (/\b(?:ENOENT|ENOTDIR|EISDIR)\b/.test(raw)) return { summary: '저장 폴더와 파일이 올바른 위치에 있는지 확인한 뒤 다시 시도해 주세요.', detail: raw };
  if (/Error invoking remote method|\bIPC\b/.test(raw)) return { summary: '저장 파일을 처리하지 못했으니 저장 폴더 상태를 확인한 뒤 다시 시도해 주세요.', detail: raw };
  // Game/schema/name validation is already written for the player.
  return { summary: raw, detail: null };
}

function SaveProblem({ message, inline = false }: { message: string; inline?: boolean }) {
  const { summary, detail } = describeProblem(message);
  return (
    <div class={inline ? 'save-slot-problem small' : 'notice'} role={inline ? undefined : 'alert'}>
      <p>{summary}</p>
      {detail && <details><summary>오류 세부 정보</summary><pre class="error-text" tabIndex={0}>{detail}</pre></details>}
    </div>
  );
}

/** The disk catalog and the active league stay outside the view, so either can change independently. */
export function SaveSlots({ store, mode: initialMode, defaultName = '', canSave, saveBeforeNewGame = false, onSave, onLoad, onClose }: Props) {
  const locale=getLocale();
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState(defaultName);
  const [rows, setRows] = useState<NamedSaveSummary[]>([]);
  const [reading, setReading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirm, setConfirm] = useState<{ kind: SaveSlotMode; row: NamedSaveSummary } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const close = () => {
    if (!locked.current) onClose();
  };
  useFocusTrap(box, () => {
    if (locked.current) return;
    if (confirm) setConfirm(null);
    else close();
  });

  useEffect(() => {
    box.current?.querySelector<HTMLElement>(initialMode === 'save' ? '#save-slot-name' : '#save-slots-title')?.focus();
  }, []);
  useEffect(() => {
    let disposed = false;
    setReading(true);
    setProblem('');
    void listNamedSaves(store).then(
      (saves) => { if (!disposed) setRows(saves); },
      (error: unknown) => { if (!disposed) setProblem(error instanceof Error ? error.message : String(error)); },
    ).finally(() => { if (!disposed) setReading(false); });
    return () => { disposed = true; };
  }, [store, revision, locale]);
  useEffect(() => {
    if (confirm) box.current?.querySelector<HTMLButtonElement>('[data-confirm-save]')?.focus();
  }, [confirm]);

  const perform = async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setWorking(true);
    setProblem('');
    try {
      await action();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      locked.current = false;
      setWorking(false);
      setConfirm(null);
    }
  };
  const chooseMode = (next: SaveSlotMode) => {
    setMode(next);
    setConfirm(null);
    setProblem('');
  };
  const manual = rows.filter((row) => row.kind === 'manual');
  const automatic = rows.filter((row) => row.kind !== 'manual');
  const listing = (saves: NamedSaveSummary[]) => (
    <ul class="plain save-slot-list">
      {saves.map((row) => (
        <li key={row.slot} data-save-slot={row.slot}>
          <div class="save-slot-description">
            <strong>{row.name}</strong>
            {row.mode!=='unknown'&&<span class="muted small">{t(row.league ? profileOf(row.league).terms.league : row.mode==='american'?'port.league.american':'port.league.korean')}</span>}
            <span>{[row.team, row.status || (row.year ? t('port.save.yearPhase', { year: row.year, phase: row.phase }) : '')].filter(Boolean).join(' · ')}</span>
            <span class="muted small">{t('port.save.savedAt', { time: savedWhen(row.savedAt) })}</span>
            {row.problem && <SaveProblem message={row.problem} inline />}
          </div>
          <button type="button" disabled={working || !!row.problem} onClick={() => { setProblem(''); setConfirm({ kind: mode, row }); }}>
            {mode === 'save' ? '덮어쓰기' : '불러오기'}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div class="overlay save-slots-overlay" onClick={(event) => event.target === event.currentTarget && close()}>
      <div class="dialog save-slots-dialog" role="dialog" aria-modal="true" aria-labelledby="save-slots-title" aria-describedby="save-slots-description" aria-busy={working} ref={box}>
        <h2 id="save-slots-title" tabIndex={0}>{saveBeforeNewGame ? '새 게임을 시작하기 전에 저장' : '저장·불러오기'}</h2>
        <p id="save-slots-description" class="muted">{saveBeforeNewGame ? '저장을 마치면 새 게임 화면으로 이동합니다.' : '게임을 이름으로 저장하고 목록에서 이어서 진행할 수 있습니다.'}</p>
        {!saveBeforeNewGame && (
          <div class="segmented" role="group" aria-label="저장 메뉴">
            {canSave && <button type="button" aria-pressed={mode === 'save'} disabled={working} onClick={() => chooseMode('save')}>저장</button>}
            <button type="button" aria-pressed={mode === 'load'} disabled={working} onClick={() => chooseMode('load')}>불러오기</button>
          </div>
        )}
        {problem && <SaveProblem message={problem} />}
        {working && <p class="notice" role="status">{mode === 'save' ? '게임을 저장하고 있습니다…' : '현재 진행을 보관하고 게임을 불러오고 있습니다…'}</p>}
        {confirm && (
          <section class="save-slot-confirm" aria-labelledby="save-slot-confirm-title">
            <h3 id="save-slot-confirm-title">{confirm.kind === 'save' ? '이 저장을 덮어쓸까요?' : '이 게임을 불러올까요?'}</h3>
            <p><strong>{confirm.row.name}</strong></p>
            <p class="small">{confirm.kind === 'save' ? '선택한 저장의 진행 상황이 현재 진행 상황으로 바뀝니다.' : canSave ? '현재 진행은 불러오기 전 백업으로 보관됩니다.' : '선택한 저장 시점부터 이어서 진행합니다.'}</p>
            <div class="actions">
              <button type="button" class="primary" data-confirm-save disabled={working} onClick={() => void perform(() => confirm.kind === 'save' ? onSave(confirm.row.name, confirm.row.slot) : onLoad(confirm.row.slot))}>
                {confirm.kind === 'save' ? '덮어쓰기 확인' : '불러오기 확인'}
              </button>
              <button type="button" disabled={working} onClick={() => setConfirm(null)}>취소</button>
            </div>
          </section>
        )}
        {mode === 'save' && canSave && (
          <form class="save-slot-new" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !confirm) void perform(() => onSave(name.trim())); }}>
            <label for="save-slot-name">저장 이름</label>
            <div class="row-actions">
              <input id="save-slot-name" value={name} maxLength={80} disabled={working || !!confirm} autoComplete="off" onInput={(event) => setName(event.currentTarget.value)} />
              <button type="submit" class="primary" disabled={working || !!confirm || !name.trim()}>새로 저장</button>
            </div>
          </form>
        )}
        <div class="save-slot-catalog" aria-live="polite">
          <h3>직접 저장한 게임</h3>
          {reading ? <p class="muted">저장 목록을 확인하고 있습니다…</p> : manual.length ? listing(manual) : <p class="muted">직접 저장한 게임이 아직 없습니다.</p>}
          {mode === 'load' && !reading && automatic.length > 0 && <><h3>자동 저장·백업</h3>{listing(automatic)}</>}
        </div>
        <div class="actions save-slot-footer">
          <button type="button" disabled={working || reading} onClick={() => { setConfirm(null); setRevision((value) => value + 1); }}>목록 새로고침</button>
          <button type="button" disabled={working} onClick={close}>닫기</button>
        </div>
      </div>
    </div>
  );
}
