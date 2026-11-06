import type { LeagueId } from '../rules/profile';
import type { SaveFile } from './format';
import { k } from '../i18n/index';
import { AUTO_SLOT, BACKUP_SLOTS, UNDO_SLOT, type SaveStore } from './store';
import {saveIdentity,catalogIdentity,currentSaveCatalog} from './summary';

export interface NamedSaveSummary {
  slot: string;
  name: string;
  kind: 'manual' | 'auto' | 'backup';
  savedAt: string;
  team: string;
  year: number | null;
  phase: string;
  phaseCode?: string;
  status: string;
  problem: string | null;
  mode:'korean'|'american'|'unknown';
  league?:LeagueId;
}

const MANUAL = /^manual-[a-z0-9-]{1,100}$/i;
const PHASES: Record<string, string> = {
  founding: '창단', futures: '퓨처스리그', regularSeason: '정규시즌',
  postseason: '포스트시즌', offseason: '오프시즌',
};
const kindOf = (slot: string): NamedSaveSummary['kind'] | null =>
  MANUAL.test(slot) ? 'manual' : slot === AUTO_SLOT ? 'auto'
    : BACKUP_SLOTS.includes(slot) || slot === UNDO_SLOT || /^backup-[a-z0-9._-]+$/i.test(slot) ? 'backup' : null;
const fallbackName = (slot: string) => slot === AUTO_SLOT ? '자동 저장'
  : slot === UNDO_SLOT ? '불러오기 전 진행'
    : BACKUP_SLOTS.includes(slot) ? `자동 백업 ${BACKUP_SLOTS.indexOf(slot) + 1}`
      : MANUAL.test(slot) ? '이름 없는 저장' : '이전 버전 백업';

function validName(name: string): string {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(name))
    throw new Error('저장 이름은 1~80자의 한 줄로 입력해 주세요.');
  return name.trim();
}

/** A slot label shares the same atomic file as its state; no separate catalog can become stale. */
export async function createNamedSave(store: SaveStore, save: SaveFile, name: string): Promise<string> {
  const label = validName(name);
  const slot = `manual-${crypto.randomUUID()}`;
  await store.put(slot, { ...save, slotMeta: { name: label } });
  return slot;
}

export async function overwriteNamedSave(store: SaveStore, slot: string, save: SaveFile, name: string): Promise<void> {
  if (!MANUAL.test(slot)) throw new Error('직접 저장한 게임만 덮어쓸 수 있습니다.');
  const label = validName(name);
  // Refuse a stale selection rather than unexpectedly creating a replacement entry.
  if (!(await store.list()).some((row) => row.slot === slot)) throw new Error('선택한 저장을 찾을 수 없습니다. 목록을 새로고침해 주세요.');
  await store.put(slot, { ...save, slotMeta: { name: label } });
}

export async function loadNamedSave(store: SaveStore, slot: string): Promise<SaveFile> {
  if (!kindOf(slot)) throw new Error('불러올 수 없는 저장 슬롯입니다.');
  const save = await store.get(slot);
  if (!save) throw new Error('선택한 저장을 찾을 수 없습니다. 목록을 새로고침해 주세요.');
  return save;
}

/** Read errors stay on their individual rows so one damaged save never hides healthy saves. */
export async function listNamedSaves(store: SaveStore): Promise<NamedSaveSummary[]> {
  const entries = (await store.list()).filter((row) => kindOf(row.slot));
  const result: NamedSaveSummary[] = [];
  for (const row of entries) {
    const summary: NamedSaveSummary = {
      slot: row.slot, name: fallbackName(row.slot), kind: kindOf(row.slot)!, savedAt: row.savedAt,
      team: '', year: null, phase: '', status: '', problem: null,mode:'unknown',
    };
    try {
      if(row.problem)throw new Error(row.problem);
      if(store.kind==='native'&&currentSaveCatalog(row.catalog)&&row.catalog.seed===row.seed&&row.catalog.savedAt===row.savedAt){
        const catalog=row.catalog;
        if(summary.kind==='manual'&&catalog.name!==null){try{summary.name=validName(catalog.name)}catch{/* Keep legacy labels usable. */}}
        Object.assign(summary,catalogIdentity(catalog));summary.year=catalog.at?.year??null;
        const phase=catalog.at?.phase??'';summary.phaseCode=phase;summary.phase=PHASES[phase]||phase;
        summary.status=summary.year?k('port.save.yearPhase',{year:summary.year,phase:summary.phase}):'새 게임';
        result.push(summary);continue;
      }
      const save = await loadNamedSave(store, row.slot);
      if (summary.kind === 'manual' && typeof save.slotMeta?.name === 'string') {
        try { summary.name = validName(save.slotMeta.name); } catch { /* Keep legacy labels usable. */ }
      }
      Object.assign(summary,saveIdentity(save));
      summary.year = save.snapshot?.at.year ?? null;
      const phase = save.snapshot?.at.phase ?? '';
      summary.phaseCode = phase;
      summary.phase = PHASES[phase] || phase;
      summary.status = summary.year ? k('port.save.yearPhase', { year: summary.year, phase: summary.phase }) : '새 게임';
      summary.savedAt = save.savedAt;
    } catch (error) {
      summary.problem = error instanceof Error ? error.message : String(error);
    }
    result.push(summary);
  }
  return result.sort((a, b) => b.savedAt.localeCompare(a.savedAt) || a.slot.localeCompare(b.slot));
}
