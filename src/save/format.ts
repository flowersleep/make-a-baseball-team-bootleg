import { leagueSaveProblem } from './profile';
import { migrateLeagueSnapshot, type ProfileMigrationInfo } from './profile-migrate';
import { k as __i18n_k } from '../i18n/index';
/* Save files. Like Draft Room, a save stores the seed and the user's decisions ("inputs") and the rest
   is recomputed. Unlike Draft Room, a league run for decades would take too long to replay from the
   start, so a save may also carry a snapshot taken at a season boundary; loading then replays only
   the inputs recorded after it. V0.1 has no decisions yet, so snapshots and inputs stay empty. */
import { RELEASE, SIM_VERSION } from '../core/version';
import { migrateState, MIGRATABLE, repairState } from './migrate';
import { stateProblem } from './check';
import type { GameDate } from '../model/types';
import { US_SAVE_FORMAT, US_SAVE_SIM, validUSGameState } from '../leagues/us/save-check';
import {usSavePhase} from '../leagues/us/save-phase';

export const SAVE_FORMAT = 'kbo-expansion-save';
export const SAVE_VERSION = 1;

export interface InputEntry {
  at: GameDate;
  kind: string;
  data: unknown;
}

export interface Snapshot {
  at: GameDate;
  state: unknown;
}

export interface SaveFile {
  format: typeof SAVE_FORMAT | typeof US_SAVE_FORMAT;
  version: typeof SAVE_VERSION;
  sim: string;
  release: string;
  seed: string;
  savedAt: string;
  snapshot: Snapshot | null;
  inputs: InputEntry[];
  /** Set when the save came from an older simulation version and its snapshot was carried forward. */
  migratedFrom?: string;
  /** Explicit profile migration notice. Completed history stays unchanged; an approved upstream update may also carry the SIM stamp. */
  /** Ephemeral result of this read, omitted when serializing so it cannot overwrite a raw migration backup later. */
  migratedProfileFrom?: ProfileMigrationInfo;
  /** Optional UI label, committed atomically with the saved league. Does not affect simulation. */
  slotMeta?: { name: string };
}

export type SaveProblem = 'notSave' | 'newerFormat' | 'otherSim' | 'damaged' | 'leagueUnavailable' | 'leagueVersion';

export class SaveError extends Error {
  constructor(
    readonly problem: SaveProblem,
    message: string,
    readonly sim?: string,
  ) {
    super(message);
    this.name = 'SaveError';
  }
}

export function makeSave(seed: string, inputs: InputEntry[] = [], snapshot: Snapshot | null = null, now = new Date()): SaveFile {
  return { format: SAVE_FORMAT, version: SAVE_VERSION, sim: SIM_VERSION, release: RELEASE, seed, savedAt: now.toISOString(), snapshot, inputs };
}

const isDate = (x: unknown): x is GameDate =>
  typeof x === 'object' && x !== null && Number.isInteger((x as GameDate).year) && typeof (x as GameDate).phase === 'string';

/** Parses and checks a save. Refuses saves from another simulation version rather than replaying them differently. */
export function parseSave(text: string): SaveFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SaveError('notSave', __i18n_k("save.format.parseSave.a9376696"));
  }
  return parseSaveValue(raw);
}

/** Shared schema checks for ordinary JSON and portable chunked JSON saves. */
export function parseSaveValue(raw:unknown):SaveFile {
  const s = raw as Partial<SaveFile>;
  if (s?.format === US_SAVE_FORMAT) {
    if (s.version !== 1) throw new SaveError('newerFormat', __i18n_k('save.format.parseSave.354b9ec0'));
    if (s.sim !== US_SAVE_SIM) throw new SaveError('otherSim', __i18n_k('save.format.parseSave.4d5932b0', { string: String(s.sim) }), String(s.sim));
    const state=s.snapshot?.state;
    if (!validUSGameState(state) || s.seed!==state.seed || s.snapshot?.at.year!==state.year || ![usSavePhase(state),state.phase==='regular'?'regularSeason':'founding'].includes(s.snapshot.at.phase) || !Array.isArray(s.inputs) || s.inputs.length || typeof s.savedAt!=='string' || !Number.isFinite(Date.parse(s.savedAt)))
      throw new SaveError('damaged', __i18n_k('save.format.parseSave.9d8aef42'));
    return s as SaveFile;
  }
  if (typeof s !== 'object' || s === null || s.format !== SAVE_FORMAT) throw new SaveError('notSave', __i18n_k("save.format.parseSave.a9376696"));
  if (typeof s.version !== 'number' || s.version > SAVE_VERSION) throw new SaveError('newerFormat', __i18n_k("save.format.parseSave.354b9ec0"));
  // An older snapshot is carried forward to the current rules (migrate.ts); anything else is refused
  // rather than silently replayed into a different history.
  const migrate = s.sim !== SIM_VERSION && MIGRATABLE.includes(String(s.sim)) && !s.inputs?.length && !!s.snapshot;
  if (s.sim !== SIM_VERSION && !migrate)
    throw new SaveError('otherSim', __i18n_k("save.format.parseSave.4d5932b0", { string: String(s.sim) }), String(s.sim));
  const inputsOk = Array.isArray(s.inputs) && s.inputs.every((i) => isDate(i?.at) && typeof i.kind === 'string');
  const snapshotOk = s.snapshot === null || (typeof s.snapshot === 'object' && isDate(s.snapshot?.at));
  if (typeof s.seed !== 'string' || !s.seed || !inputsOk || !snapshotOk || typeof s.savedAt !== 'string')
    throw new SaveError('damaged', __i18n_k("save.format.parseSave.9d8aef42"));
  const profileProblem = leagueSaveProblem(s.snapshot?.state);
  if (profileProblem) {
    // Approved upstream/content releases have explicit profile routes. Carry their
    // explicit profile route and simulation stamp forward together; never use KBO repair.
    const snapshotState = s.snapshot?.state as { sim?: unknown } | undefined;
    const profileSimUpdate = migrate && ['2.0.77','2.0.84','2.0.84-club.1','2.0.88-club.1'].includes(String(s.sim)) && snapshotState?.sim === s.sim;
    const migrated = profileProblem.problem === 'leagueVersion' && (!migrate || profileSimUpdate) && !s.inputs!.length
      ? migrateLeagueSnapshot(s.snapshot?.state) : null;
    if (!migrated) throw new SaveError(profileProblem.problem, profileProblem.message);
    if (profileSimUpdate) migrated.state.sim = SIM_VERSION;
    const migratedProblem = leagueSaveProblem(migrated.state);
    if (migratedProblem) throw new SaveError(migratedProblem.problem, migratedProblem.message);
    const problem = stateProblem(migrated.state);
    if (problem) throw new SaveError('damaged', __i18n_k('save.format.parseSave.7796c03c', { problem }));
    repairState(migrated.state);
    return { ...(s as SaveFile), ...(profileSimUpdate ? { sim: SIM_VERSION, migratedFrom: String(s.sim) } : {}),
      snapshot: { ...s.snapshot!, state: migrated.state }, migratedProfileFrom: migrated.info };
  }
  if (migrate) {
    const from = String(s.sim);
    const state = (s.snapshot as Snapshot).state as { teams?: unknown; rosters?: unknown; league?: unknown } | undefined;
    // A profile with an old common SIM stamp still needs the explicit route above.
    // A current-profile/old-SIM pair cannot be repaired with Korean migration rules.
    if (state?.league !== undefined && state.league !== 'kbo')
      throw new SaveError('otherSim', __i18n_k('save.format.parseSave.4d5932b0', { string: from }), from);
    if (!state?.teams || !state.rosters) throw new SaveError('damaged', __i18n_k("save.format.parseSave.8f84f785"));
    try {
      migrateState(state, from);
      repairState(state);
    } catch {
      throw new SaveError('otherSim', __i18n_k("save.format.parseSave.cab491bc", { from: from }), from);
    }
    const problem = stateProblem(state);
    if (problem) throw new SaveError('damaged', __i18n_k("save.format.parseSave.7796c03c", { problem: problem }));
    return { ...(s as SaveFile), sim: SIM_VERSION, migratedFrom: from };
  }
  // 1.4.1: the league inside must be whole too, or the page would break showing it.
  if (s.snapshot?.state) repairState(s.snapshot.state);
  const problem = s.snapshot ? stateProblem(s.snapshot.state) : null;
  if (problem) throw new SaveError('damaged', __i18n_k("save.format.parseSave.7796c03c", { problem: problem }));
  if (s.migratedProfileFrom) { const { migratedProfileFrom: _readNotice, ...current } = s; return current as SaveFile; }
  return s as SaveFile;
}

export const serializeSave = (save: SaveFile): string => {
  if (!save.migratedProfileFrom) return JSON.stringify(save);
  const { migratedProfileFrom: _readNotice, ...persisted } = save;
  return JSON.stringify(persisted);
};
