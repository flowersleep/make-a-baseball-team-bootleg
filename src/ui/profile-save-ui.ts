import resource from '../i18n/profiles/npb-save-ui.json';
import { getDisplayLocale as getLocale, t } from '../i18n';
import type { NamedSaveSummary } from '../save/slots';
import { AUTO_SLOT, UNDO_SLOT, BACKUP_SLOTS } from '../save/store';

/** Preserve the existing Korean-shell text byte for byte; only new profile UI opts in. */
export const profileSaveText = (key: keyof typeof resource, profile = false) => resource[key][profile ? getLocale() : 'ko'];
export function saveSlotName(row: NamedSaveSummary): string {
  if (!row.league || row.league === 'kbo' || row.kind === 'manual') return row.name;
  if(row.slot===AUTO_SLOT)return profileSaveText('auto',true);
  if(row.slot===UNDO_SLOT)return profileSaveText('undo',true);
  const backup=BACKUP_SLOTS.indexOf(row.slot);
  return backup>=0?profileSaveText('backup',true).replace('{n}',String(backup+1)):profileSaveText('legacyBackup',true);
}
export function saveSlotStatus(row: NamedSaveSummary): string {
  if (!row.league || row.league === 'kbo') return row.status || (row.year ? t('port.save.yearPhase', {year: row.year, phase: row.phase}) : '');
  const phases = ['founding', 'futures', 'regularSeason', 'postseason', 'offseason'] as const;
  const key = phases.find((phase) => phase === row.phaseCode || phase === row.phase || resource[phase].ko === row.phase);
  const phase = key ? profileSaveText(key, true) : row.phase;
  return row.year ? t('port.save.yearPhase', {year: row.year, phase}) : row.status;
}
