import { profileOf, type LeagueId } from '../rules/profile';
import { profileSaveText, saveSlotStatus, saveSlotName } from './profile-save-ui';
import { useEffect, useRef, useState } from 'preact/hooks';
import { listNamedSaves, type NamedSaveSummary } from '../save/slots';
import type { SaveStore } from '../save/store';
import { useFocusTrap } from './modal';
import { getDisplayLocale as getLocale, t } from '../i18n/index';
import './save-slots.css';

export type SaveSlotMode = 'save' | 'load';

interface Props {
  activeLeague?: LeagueId;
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
  return Number.isNaN(date.getTime()) ? t('port.save.timeUnknown') : date.toLocaleString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', es: 'es-419' }[getLocale()], { dateStyle: 'medium', timeStyle: 'short' });
};

/** Keep actionable game copy separate from native IPC diagnostics, without hiding the original cause. */
function describeProblem(raw: string, profile: boolean): { summary: string; detail: string | null } {
  const text = (key: Parameters<typeof profileSaveText>[0]) => profileSaveText(key, profile);
  const damaged = raw.match(/SAVE_CORRUPT:\s*([\s\S]+)/)?.[1];
  if (damaged) return { summary: t('port.save.corrupt'), detail: raw };
  if (/\b(?:EPERM|EACCES)\b/.test(raw)) return { summary: text('access'), detail: raw };
  if (/\bENOSPC\b/.test(raw)) return { summary: text('space'), detail: raw };
  if (/\b(?:ENOENT|ENOTDIR|EISDIR)\b/.test(raw)) return { summary: text('location'), detail: raw };
  if (/Error invoking remote method|\bIPC\b/.test(raw)) return { summary: text('ipc'), detail: raw };
  // Game/schema/name validation is already written for the player.
  return { summary: raw, detail: null };
}

function SaveProblem({ message, inline = false, profile = false }: { message: string; inline?: boolean; profile?: boolean }) {
  const { summary, detail } = describeProblem(message, profile);
  const text = (key: Parameters<typeof profileSaveText>[0]) => profileSaveText(key, profile);
  return (
    <div class={inline ? 'save-slot-problem small' : 'notice'} role={inline ? undefined : 'alert'}>
      <p>{summary}</p>
      {detail && <details><summary>{text('details')}</summary><pre class="error-text" tabIndex={0}>{detail}</pre></details>}
    </div>
  );
}

/** The disk catalog and the active league stay outside the view, so either can change independently. */
export function SaveSlots({ store, mode: initialMode, defaultName = '', canSave, saveBeforeNewGame = false, onSave, onLoad, onClose, activeLeague = 'kbo' }: Props) {
  const profile = activeLeague !== 'kbo';
  const text = (key: Parameters<typeof profileSaveText>[0]) => profileSaveText(key, profile);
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
            <strong>{saveSlotName(row)}</strong>
            {row.mode!=='unknown'&&<span class="muted small">{t(row.league ? profileOf(row.league).terms.league : row.mode==='american'?'port.league.american':'port.league.korean')}</span>}
            <span>{[row.team, saveSlotStatus(row)].filter(Boolean).join(' · ')}</span>
            <span class="muted small">{t('port.save.savedAt', { time: savedWhen(row.savedAt) })}</span>
            {row.problem && <SaveProblem message={row.problem} inline profile={profile} />}
          </div>
          <button type="button" disabled={working || !!row.problem} onClick={() => { setProblem(''); setConfirm({ kind: mode, row }); }}>
            {mode === 'save' ? text('overwrite') : text('load')}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div class="overlay save-slots-overlay" onClick={(event) => event.target === event.currentTarget && close()}>
      <div class="dialog save-slots-dialog" role="dialog" aria-modal="true" aria-labelledby="save-slots-title" aria-describedby="save-slots-description" aria-busy={working} ref={box}>
        <h2 id="save-slots-title" tabIndex={0}>{saveBeforeNewGame ? text('before') : text('title')}</h2>
        <p id="save-slots-description" class="muted">{saveBeforeNewGame ? text('afterSave') : text('description')}</p>
        {!saveBeforeNewGame && (
          <div class="segmented" role="group" aria-label={text('menu')}>
            {canSave && <button type="button" aria-pressed={mode === 'save'} disabled={working} onClick={() => chooseMode('save')}>{text('save')}</button>}
            <button type="button" aria-pressed={mode === 'load'} disabled={working} onClick={() => chooseMode('load')}>{text('load')}</button>
          </div>
        )}
        {problem && <SaveProblem message={problem} profile={profile} />}
        {working && <p class="notice" role="status">{mode === 'save' ? text('saving') : text('loading')}</p>}
        {confirm && (
          <section class="save-slot-confirm" aria-labelledby="save-slot-confirm-title">
            <h3 id="save-slot-confirm-title">{confirm.kind === 'save' ? text('confirmOverwrite') : text('confirmLoad')}</h3>
            <p><strong>{saveSlotName(confirm.row)}</strong></p>
            <p class="small">{confirm.kind === 'save' ? text('overwriteNote') : canSave ? text('backupNote') : text('continueNote')}</p>
            <div class="actions">
              <button type="button" class="primary" data-confirm-save disabled={working} onClick={() => void perform(() => confirm.kind === 'save' ? onSave(confirm.row.name, confirm.row.slot) : onLoad(confirm.row.slot))}>
                {confirm.kind === 'save' ? text('overwriteConfirm') : text('loadConfirm')}
              </button>
              <button type="button" disabled={working} onClick={() => setConfirm(null)}>{text('cancel')}</button>
            </div>
          </section>
        )}
        {mode === 'save' && canSave && (
          <form class="save-slot-new" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !confirm) void perform(() => onSave(name.trim())); }}>
            <label for="save-slot-name">{text('name')}</label>
            <div class="row-actions">
              <input id="save-slot-name" value={name} maxLength={80} disabled={working || !!confirm} autoComplete="off" onInput={(event) => setName(event.currentTarget.value)} />
              <button type="submit" class="primary" disabled={working || !!confirm || !name.trim()}>{text('new')}</button>
            </div>
          </form>
        )}
        <div class="save-slot-catalog" aria-live="polite">
          <h3>{text('manual')}</h3>
          {reading ? <p class="muted">{text('reading')}</p> : manual.length ? listing(manual) : <p class="muted">{text('empty')}</p>}
          {mode === 'load' && !reading && automatic.length > 0 && <><h3>{text('backups')}</h3>{listing(automatic)}</>}
        </div>
        <div class="actions save-slot-footer">
          <button type="button" disabled={working || reading} onClick={() => { setConfirm(null); setRevision((value) => value + 1); }}>{text('refresh')}</button>
          <button type="button" disabled={working} onClick={close}>{text('close')}</button>
        </div>
      </div>
    </div>
  );
}
