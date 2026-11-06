/* Data equipment (club-content foundation). Everything the game's Savant shows today stays free for every club (the
   user's decision): percentiles, spray chart, pitch mix and velocity, run values, zones, head-to-head. Equipment adds
   two things on top:

   1. Scouting reach — whose tracking data the club can read. Today's Savant reads our players and the league's
      regulars from the box scores; equipment widens reach to tracking detail of other clubs' players, the amateurs and
      the leagues abroad (scope below).
   2. New views — the extra Savant pages (savant/views.ts) that need measured data the game does not show yet.

   Names are generic (the project's fictional-name policy); the comment says which real kind of device each stands for. */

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
  /** Gameplay effects beyond showing data (results change: SIM_VERSION when C2b wires them). */
  effects?: Partial<Record<'newPitch.success' | 'injury.warning' | 'drill.hitting' | 'scouting.amateur' | 'scouting.foreign' | 'defense.positioning', number>>;
}

export const EQUIPMENT: readonly Equipment[] = [
  { id: 'portableTracker', label: '휴대형 투구 추적기', realKind: 'portable pitch tracker (Rapsodo-type)', tier: 1, needs: [], cost: 30_000, upkeep: 3_000, staff: 0, scope: 'own' },
  { id: 'batSensor', label: '배트 스윙 센서', realKind: 'bat-mounted swing sensor (Blast-type)', tier: 1, needs: [], cost: 10_000, upkeep: 1_000, staff: 0, effects: { 'drill.hitting': 1 } },
  { id: 'parkRadar', label: '구장 도플러 레이더', realKind: 'stadium radar (TrackMan-type)', tier: 2, needs: ['portableTracker'], cost: 150_000, upkeep: 15_000, staff: 1, scope: 'homeGames' },
  { id: 'highSpeedCam', label: '초고속 카메라', realKind: 'high-speed camera (Edgertronic-type)', tier: 2, needs: ['portableTracker'], cost: 40_000, upkeep: 4_000, staff: 1, effects: { 'newPitch.success': 8 } },
  { id: 'showcaseKit', label: '이동식 쇼케이스 장비', realKind: 'portable radar crew for amateur showcases', tier: 2, needs: ['portableTracker'], cost: 50_000, upkeep: 8_000, staff: 1, scope: 'amateur', effects: { 'scouting.amateur': 0.15 } },
  { id: 'opticalTracking', label: '광학 추적 시스템', realKind: 'optical player tracking (Hawk-Eye-type)', tier: 3, needs: ['parkRadar'], cost: 400_000, upkeep: 40_000, staff: 2, scope: 'league', effects: { 'defense.positioning': 0.03 } },
  { id: 'motionCapture', label: '마커리스 동작 분석', realKind: 'markerless biomechanics (KinaTrax-type)', tier: 3, needs: ['highSpeedCam'], cost: 250_000, upkeep: 25_000, staff: 2, effects: { 'injury.warning': 1 } },
  { id: 'globalFeed', label: '해외 리그 데이터 계약', realKind: 'licensed overseas tracking feed', tier: 3, needs: ['parkRadar'], cost: 60_000, upkeep: 30_000, staff: 1, scope: 'overseas', effects: { 'scouting.foreign': 0.2 } },
  { id: 'platform', label: '자체 데이터 플랫폼', realKind: 'in-house data warehouse and models', tier: 4, needs: ['opticalTracking', 'motionCapture'], cost: 300_000, upkeep: 60_000, staff: 6 },
];

export const equipmentDef = (id: string) => {
  const e = EQUIPMENT.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown equipment: ${id}`);
  return e;
};

/** Can the club install this now (its prerequisites owned, staff enough)? */
export function installProblem(owned: readonly string[], id: string, analysts: number): 'owned' | 'needs' | 'staff' | null {
  const e = equipmentDef(id);
  if (owned.includes(id)) return 'owned';
  if (!e.needs.every((n) => owned.includes(n))) return 'needs';
  const used = owned.reduce((t, o) => t + equipmentDef(o).staff, 0);
  if (used + e.staff > analysts) return 'staff';
  return null;
}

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
