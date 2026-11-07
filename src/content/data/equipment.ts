/* Data equipment (club-content foundation). Everything the game's Savant shows today stays free for every club (the
   user's decision): percentiles, spray chart, pitch mix and velocity, run values, zones, head-to-head. Equipment adds
   two things on top:

   1. Scouting reach — whose tracking data the club can read. Today's Savant reads our players and the league's
      regulars from the box scores; equipment widens reach to tracking detail of other clubs' players, the amateurs and
      the leagues abroad (scope below).
   2. New views — the extra Savant pages (savant/views.ts) that need measured data the game does not show yet.

   It must not take away or repeat what the game shows: the draft combine's measurements stay public to every club
   (combine.ts), the scouting director's accuracy stays the staff's (staff.ts), and the head of analytics keeps his
   defence and platoon effects; equipment adds on top within the campus EFFECT_CAPS. The analysts it needs come from
   the data centre's level (the game's analytics facility) and the head of analytics (analystsFor). A history game
   offers a device only from its year (`from`).

   Names are generic (the project's fictional-name policy); the comment says which real kind of device each stands for. */
import { k } from '../../i18n/index';

export type Scope = 'own' | 'homeGames' | 'league' | 'amateur' | 'overseas';

export interface Equipment {
  id: string;
  label: string;
  /** Real-world kind it stands for (documentation only). */
  realKind: string;
  tier: 1 | 2 | 3 | 4;
  needs: string[];
  cost: number;
  upkeep: number;
  /** Analysts (data centre staff) it takes to run. */
  staff: number;
  scope?: Scope;
  /** A history game offers it from this season (game assumption: when such devices spread). */
  from: number;
  /** Gameplay effects beyond showing data (results change: SIM_VERSION when C2b wires them). */
  effects?: Partial<Record<'newPitch.success' | 'injury.warning' | 'drill.hitting' | 'scouting.amateur' | 'scouting.foreign' | 'defense.positioning', number>>;
}

/** A tier opens as a whole: every device of a tier needs the same devices of the tier below (the core ones; the
    showcase kit is a scouting branch and opens nothing) and the same history year, so devices of one tier always
    unlock together (optical tracking and markerless motion capture both open with the radar and the camera). */
export const TIER_NEEDS: Record<Equipment['tier'], string[]> = { 1: [], 2: ['portableTracker'], 3: ['parkRadar', 'highSpeedCam'], 4: ['opticalTracking', 'motionCapture'] };
/** A history game offers a tier from this season (game assumption: when such devices spread in pro clubs). */
export const TIER_FROM: Record<Equipment['tier'], number> = { 1: 2010, 2: 2013, 3: 2018, 4: 2020 };

type Row = Omit<Equipment, 'needs' | 'from'>;
const rows: Row[] = [
  { id: 'portableTracker', label: k('port.content.equipment.portableTracker'), realKind: 'portable pitch tracker (Rapsodo-type)', tier: 1, cost: 30_000, upkeep: 3_000, staff: 0, scope: 'own' },
  { id: 'batSensor', label: k('port.content.equipment.batSensor'), realKind: 'bat-mounted swing sensor (Blast-type)', tier: 1, cost: 10_000, upkeep: 1_000, staff: 0, effects: { 'drill.hitting': 1 } },
  { id: 'parkRadar', label: k('port.content.equipment.parkRadar'), realKind: 'stadium radar (TrackMan-type)', tier: 2, cost: 150_000, upkeep: 15_000, staff: 1, scope: 'homeGames' },
  { id: 'highSpeedCam', label: k('port.content.equipment.highSpeedCam'), realKind: 'high-speed camera (Edgertronic-type)', tier: 2, cost: 40_000, upkeep: 4_000, staff: 1, effects: { 'newPitch.success': 8 } },
  { id: 'showcaseKit', label: k('port.content.equipment.showcaseKit'), realKind: 'portable radar crew for amateur showcases', tier: 2, cost: 50_000, upkeep: 8_000, staff: 1, scope: 'amateur', effects: { 'scouting.amateur': 0.15 } },
  { id: 'opticalTracking', label: k('port.content.equipment.opticalTracking'), realKind: 'optical player tracking (Hawk-Eye-type)', tier: 3, cost: 400_000, upkeep: 40_000, staff: 1, scope: 'league', effects: { 'defense.positioning': 0.03 } },
  { id: 'motionCapture', label: k('port.content.equipment.motionCapture'), realKind: 'markerless biomechanics (KinaTrax-type)', tier: 3, cost: 250_000, upkeep: 25_000, staff: 1, effects: { 'injury.warning': 1 } },
  { id: 'globalFeed', label: k('port.content.equipment.globalFeed'), realKind: 'licensed overseas tracking feed', tier: 3, cost: 60_000, upkeep: 30_000, staff: 1, scope: 'overseas', effects: { 'scouting.foreign': 0.2 } },
  { id: 'platform', label: k('port.content.equipment.platform'), realKind: 'in-house data warehouse and models', tier: 4, cost: 300_000, upkeep: 60_000, staff: 2 },
];

export const EQUIPMENT: readonly Equipment[] = rows.map((r) => ({ ...r, needs: TIER_NEEDS[r.tier], from: TIER_FROM[r.tier] }));

export const equipmentDef = (id: string) => {
  const e = EQUIPMENT.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown equipment: ${id}`);
  return e;
};

/** Can the club install this now (its prerequisites owned, staff enough)? */
export function installProblem(owned: readonly string[], id: string, analysts: number, history?: { season: number }): 'owned' | 'needs' | 'staff' | 'era' | null {
  const e = equipmentDef(id);
  if (owned.includes(id)) return 'owned';
  if (history && history.season < e.from) return 'era';
  if (!e.needs.every((n) => owned.includes(n))) return 'needs';
  const used = owned.reduce((t, o) => t + equipmentDef(o).staff, 0);
  if (used + e.staff > analysts) return 'staff';
  return null;
}

/** Analysts available: the front office's three, the data centre's level (the game's analytics facility, 0–2: +3, +5)
    and the head of analytics (60+: +1, 70+: +2). Tiers 1–2 fit the front office alone, all of tier 3 fits a data
    centre at level 1, and the platform a data centre at level 2 (or level 1 and a strong head of analytics):
    tests/club-content.test.ts holds these together. */
export const ANALYSTS_BASE = 3;
export const analystsFor = (dataCenterLevel: number, analyticsRating: number) =>
  ANALYSTS_BASE + [0, 3, 5][Math.min(2, Math.max(0, dataCenterLevel))]! + (analyticsRating >= 70 ? 2 : analyticsRating >= 60 ? 1 : 0);

/** The widest set of scopes the owned equipment gives ('own' always). */
export function scopesOf(owned: readonly string[]): Set<Scope> {
  const out = new Set<Scope>(['own']);
  for (const id of owned) {
    const s = equipmentDef(id).scope;
    if (s) out.add(s);
    if (s === 'league') out.add('homeGames');
  }
  return out;
}

/** May the club read this player's measured (tracking) data? `own` / their home game / league / amateur / abroad. */
export function canRead(owned: readonly string[], who: Scope): boolean {
  return scopesOf(owned).has(who);
}
