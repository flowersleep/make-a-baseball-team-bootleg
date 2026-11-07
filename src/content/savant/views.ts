/* The Savant view catalog (club-content foundation), modelled on the public Baseball Savant site's player pages and
   leaderboards. Each view says what it draws, what data it needs, and what opens it:

   - `base`: shown today (ui/Savant.tsx) — stays free.
   - `free`: new, but computable from what the engine already records (box totals, batted-ball profile, zones, pitch
     tracking from tracking.ts) — free too, so they come first (C2a).
   - `equipment`: needs a device (data/equipment.ts) because the data is "measured" — the engine must start writing it
     (C2b: new per-event fields, no extra random draws, display-only unless the handoff says otherwise).

   `source` lists the engine data it reads; `needs` lists data the engine does not keep yet.

   The rule that keeps it fair to what exists: an equipment view shows only data the game does not show today (its
   `needs` is never empty). Today's numbers (the percentiles with OAA and sprint among them, every pitch's speed, spin,
   movement, release and extension from tracking.ts, the combine's measurements) stay open to every club for every
   player. Scope (equipment.ts) applies to the new measured data only. */
import { k } from '../../i18n/index';

export type ViewKind = 'percentile' | 'scatter' | 'heatmap' | 'distribution' | 'timeline' | 'table' | 'field' | 'diagram';
export type ViewGroup = 'overview' | 'batting' | 'pitching' | 'fielding' | 'running' | 'batTracking' | 'scouting';
export type Gate = { kind: 'base' } | { kind: 'free' } | { kind: 'equipment'; id: string };

export interface SavantView {
  id: string;
  group: ViewGroup;
  kind: ViewKind;
  label: string;
  gate: Gate;
  source: string[];
  needs?: string[];
  /** Pitchers, hitters or both. */
  who: 'bat' | 'pit' | 'both';
}

const base: Gate = { kind: 'base' }, free: Gate = { kind: 'free' };
const eq = (id: string): Gate => ({ kind: 'equipment', id });

export const SAVANT_VIEWS: readonly SavantView[] = [
  // Today's views (ui/Savant.tsx)
  { id: 'percentiles', group: 'overview', kind: 'percentile', label: k('port.content.savant.percentiles'), gate: base, source: ['savant.percentilesOf'], who: 'both' },
  { id: 'spray', group: 'batting', kind: 'field', label: k('port.content.savant.spray'), gate: base, source: ['savant.sprayOf', 'layout.layoutOf'], who: 'bat' },
  { id: 'mix', group: 'pitching', kind: 'timeline', label: k('port.content.savant.mix'), gate: base, source: ['savant.mixBySeason'], who: 'pit' },
  { id: 'runValues', group: 'overview', kind: 'table', label: k('port.content.savant.runValues'), gate: base, source: ['savant.valuesOf', 'runvalue'], who: 'both' },
  { id: 'zones', group: 'batting', kind: 'heatmap', label: k('port.content.savant.zones'), gate: base, source: ['zones'], who: 'both' },
  { id: 'headToHead', group: 'overview', kind: 'table', label: k('port.content.savant.headToHead'), gate: base, source: ['matchups'], who: 'both' },
  { id: 'arsenal', group: 'pitching', kind: 'table', label: k('port.content.savant.arsenal'), gate: base, source: ['tracking.trackingOf'], who: 'pit' },

  // New, from data the engine has (C2a). Drawn in ui/SavantExtra.tsx (league/savant-extra.ts) except the two by
  // count, which need count-level totals the lines do not keep yet (`count.totals`, written without random numbers
  // with C2b's measured data).
  { id: 'movementChart', group: 'pitching', kind: 'scatter', label: k('port.content.savant.movementChart'), gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'releasePoint', group: 'pitching', kind: 'scatter', label: k('port.content.savant.releasePoint'), gate: free, source: ['tracking.armAngle', 'tracking.trackingOf'], who: 'pit' },
  { id: 'veloDistribution', group: 'pitching', kind: 'distribution', label: k('port.content.savant.veloDistribution'), gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'battedBallProfile', group: 'batting', kind: 'distribution', label: k('port.content.savant.battedBallProfile'), gate: free, source: ['battedball'], who: 'both' },
  { id: 'expectedVsActual', group: 'batting', kind: 'timeline', label: k('port.content.savant.expectedVsActual'), gate: free, source: ['savant.xwobaOf'], who: 'both' },
  { id: 'rollingWoba', group: 'batting', kind: 'timeline', label: k('port.content.savant.rollingWoba'), gate: free, source: ['gamelog'], who: 'bat' },
  { id: 'countSplits', group: 'batting', kind: 'table', label: k('port.content.savant.countSplits'), gate: free, source: ['pitchfeed'], needs: ['count.totals'], who: 'both' },
  { id: 'pitchRunValueByCount', group: 'pitching', kind: 'heatmap', label: k('port.content.savant.pitchRunValueByCount'), gate: free, source: ['runvalue', 'pitchfeed'], needs: ['count.totals'], who: 'pit' },
  { id: 'leaderboards', group: 'overview', kind: 'table', label: k('port.content.savant.leaderboards'), gate: free, source: ['savant.percentilesOf'], who: 'both' },

  // Measured data (C2b): equipment opens them
  { id: 'spinRate', group: 'pitching', kind: 'distribution', label: k('port.content.savant.spinRate'), gate: eq('portableTracker'), source: ['tracking.trackingOf'], needs: ['pitch.activeSpin'], who: 'pit' },
  { id: 'spinAxis', group: 'pitching', kind: 'diagram', label: k('port.content.savant.spinAxis'), gate: eq('portableTracker'), source: ['tracking.trackingOf'], needs: ['pitch.observedAxis'], who: 'pit' },
  { id: 'evLaScatter', group: 'batting', kind: 'scatter', label: k('port.content.savant.evLaScatter'), gate: eq('parkRadar'), source: ['battedball'], needs: ['event.exitVelo', 'event.launchAngle'], who: 'both' },
  { id: 'extension', group: 'pitching', kind: 'percentile', label: k('port.content.savant.extension'), gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'pitchTempo', group: 'pitching', kind: 'table', label: k('port.content.savant.pitchTempo'), gate: eq('parkRadar'), source: [], needs: ['pitch.tempo'], who: 'pit' },
  { id: 'gripVideo', group: 'pitching', kind: 'diagram', label: k('port.content.savant.gripVideo'), gate: eq('highSpeedCam'), source: ['pitches'], needs: ['pitch.gripCard'], who: 'pit' },
  { id: 'sprintSpeed', group: 'running', kind: 'percentile', label: k('port.content.savant.sprintSpeed'), gate: eq('opticalTracking'), source: ['players.speed'], needs: ['event.homeToFirst'], who: 'bat' },
  { id: 'baserunningValue', group: 'running', kind: 'table', label: k('port.content.savant.baserunningValue'), gate: eq('opticalTracking'), source: ['runvalue'], needs: ['event.extraBase'], who: 'bat' },
  { id: 'oaaMap', group: 'fielding', kind: 'field', label: k('port.content.savant.oaaMap'), gate: eq('opticalTracking'), source: ['fielding'], needs: ['event.catchProbability'], who: 'bat' },
  { id: 'jumps', group: 'fielding', kind: 'table', label: k('port.content.savant.jumps'), gate: eq('opticalTracking'), source: [], needs: ['event.routeEfficiency'], who: 'bat' },
  { id: 'armStrength', group: 'fielding', kind: 'percentile', label: k('port.content.savant.armStrength'), gate: eq('opticalTracking'), source: ['positions'], needs: ['event.throwSpeed'], who: 'bat' },
  { id: 'popTime', group: 'fielding', kind: 'percentile', label: k('port.content.savant.popTime'), gate: eq('opticalTracking'), source: ['positions'], needs: ['event.popTime'], who: 'bat' },
  { id: 'batSpeed', group: 'batTracking', kind: 'percentile', label: k('port.content.savant.batSpeed'), gate: eq('batSensor'), source: [], needs: ['swing.batSpeed', 'swing.length'], who: 'bat' },
  { id: 'squaredUp', group: 'batTracking', kind: 'percentile', label: k('port.content.savant.squaredUp'), gate: eq('batSensor'), source: [], needs: ['swing.squaredUp'], who: 'bat' },
  { id: 'attackAngle', group: 'batTracking', kind: 'distribution', label: k('port.content.savant.attackAngle'), gate: eq('batSensor'), source: [], needs: ['swing.attackAngle'], who: 'bat' },
  { id: 'mechanics', group: 'pitching', kind: 'timeline', label: k('port.content.savant.mechanics'), gate: eq('motionCapture'), source: ['injuries'], needs: ['pitch.armSlotDrift'], who: 'pit' },

  // Scouting reach (scope, not a page): other clubs, amateurs, abroad
  { id: 'amateurBoard', group: 'scouting', kind: 'table', label: k('port.content.savant.amateurBoard'), gate: eq('showcaseKit'), source: ['combine', 'amateur'], needs: ['amateur.showcase'], who: 'both' },
  { id: 'overseasBoard', group: 'scouting', kind: 'table', label: k('port.content.savant.overseasBoard'), gate: eq('globalFeed'), source: ['foreignpool'], needs: ['overseas.tracking'], who: 'both' },
];

export const viewOpen = (v: SavantView, owned: readonly string[]) => v.gate.kind !== 'equipment' || owned.includes(v.gate.id);
