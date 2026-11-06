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
  { id: 'percentiles', group: 'overview', kind: 'percentile', label: '백분위 순위', gate: base, source: ['savant.percentilesOf'], who: 'both' },
  { id: 'spray', group: 'batting', kind: 'field', label: '타구 분포(스프레이 차트)', gate: base, source: ['savant.sprayOf', 'layout.layoutOf'], who: 'bat' },
  { id: 'mix', group: 'pitching', kind: 'timeline', label: '구종 비율·구속 추이', gate: base, source: ['savant.mixBySeason'], who: 'pit' },
  { id: 'runValues', group: 'overview', kind: 'table', label: '득점 가치(구종·타격·주루·수비)', gate: base, source: ['savant.valuesOf', 'runvalue'], who: 'both' },
  { id: 'zones', group: 'batting', kind: 'heatmap', label: '존별 타격·피안타', gate: base, source: ['zones'], who: 'both' },
  { id: 'headToHead', group: 'overview', kind: 'table', label: '상대 전적', gate: base, source: ['matchups'], who: 'both' },
  { id: 'arsenal', group: 'pitching', kind: 'table', label: '구종별 구속·회전·무브먼트', gate: base, source: ['tracking.trackingOf'], who: 'pit' },

  // New, from data the engine has (C2a)
  { id: 'movementChart', group: 'pitching', kind: 'scatter', label: '구종 무브먼트 차트(수평·수직, 리그 평균 대비)', gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'releasePoint', group: 'pitching', kind: 'scatter', label: '릴리스 포인트·팔 각도', gate: free, source: ['tracking.armAngle', 'tracking.trackingOf'], who: 'pit' },
  { id: 'veloDistribution', group: 'pitching', kind: 'distribution', label: '구속 분포(구종별)', gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'battedBallProfile', group: 'batting', kind: 'distribution', label: '타구 유형(땅볼·라인드라이브·뜬공·팝업, 당겨침·밀어침)', gate: free, source: ['battedball'], who: 'both' },
  { id: 'expectedVsActual', group: 'batting', kind: 'timeline', label: '기대 성적 대 실제(xwOBA–wOBA, 시즌·월별)', gate: free, source: ['savant.xwobaOf'], who: 'both' },
  { id: 'rollingWoba', group: 'batting', kind: 'timeline', label: '최근 50타석 이동 xwOBA', gate: free, source: ['gamelog'], who: 'bat' },
  { id: 'countSplits', group: 'batting', kind: 'table', label: '볼카운트별 결과', gate: free, source: ['pitchfeed'], who: 'both' },
  { id: 'pitchRunValueByCount', group: 'pitching', kind: 'heatmap', label: '구종×카운트 득점 가치', gate: free, source: ['runvalue', 'pitchfeed'], who: 'pit' },
  { id: 'leaderboards', group: 'overview', kind: 'table', label: '리그 리더보드(지표 선택, 정렬)', gate: free, source: ['savant.percentilesOf'], who: 'both' },

  // Measured data (C2b): equipment opens them
  { id: 'spinRate', group: 'pitching', kind: 'distribution', label: '액티브 스핀·회전 효율(관측)', gate: eq('portableTracker'), source: ['tracking.trackingOf'], needs: ['pitch.activeSpin'], who: 'pit' },
  { id: 'spinAxis', group: 'pitching', kind: 'diagram', label: '회전축 시계(관측 대 회전 기반 무브먼트)', gate: eq('portableTracker'), source: ['tracking.trackingOf'], needs: ['pitch.observedAxis'], who: 'pit' },
  { id: 'evLaScatter', group: 'batting', kind: 'scatter', label: '타구 속도×발사각 산점도(배럴 영역)', gate: eq('parkRadar'), source: ['battedball'], needs: ['event.exitVelo', 'event.launchAngle'], who: 'both' },
  { id: 'extension', group: 'pitching', kind: 'percentile', label: '익스텐션·체감 구속', gate: free, source: ['tracking.trackingOf'], who: 'pit' },
  { id: 'pitchTempo', group: 'pitching', kind: 'table', label: '투구 간격(주자 유무)', gate: eq('parkRadar'), source: [], needs: ['pitch.tempo'], who: 'pit' },
  { id: 'gripVideo', group: 'pitching', kind: 'diagram', label: '그립·릴리스 영상 카드', gate: eq('highSpeedCam'), source: ['pitches'], needs: ['pitch.gripCard'], who: 'pit' },
  { id: 'sprintSpeed', group: 'running', kind: 'percentile', label: '홈→1루 시간·최고 속도 구간(세부)', gate: eq('opticalTracking'), source: ['players.speed'], needs: ['event.homeToFirst'], who: 'bat' },
  { id: 'baserunningValue', group: 'running', kind: 'table', label: '주루 득점 가치(추가 진루·도루)', gate: eq('opticalTracking'), source: ['runvalue'], needs: ['event.extraBase'], who: 'bat' },
  { id: 'oaaMap', group: 'fielding', kind: 'field', label: 'OAA 방향별 지도(세부)', gate: eq('opticalTracking'), source: ['fielding'], needs: ['event.catchProbability'], who: 'bat' },
  { id: 'jumps', group: 'fielding', kind: 'table', label: '외야수 첫발·경로 효율', gate: eq('opticalTracking'), source: [], needs: ['event.routeEfficiency'], who: 'bat' },
  { id: 'armStrength', group: 'fielding', kind: 'percentile', label: '송구 속도(포지션별)', gate: eq('opticalTracking'), source: ['positions'], needs: ['event.throwSpeed'], who: 'bat' },
  { id: 'popTime', group: 'fielding', kind: 'percentile', label: '포수 팝타임', gate: eq('opticalTracking'), source: ['positions'], needs: ['event.popTime'], who: 'bat' },
  { id: 'batSpeed', group: 'batTracking', kind: 'percentile', label: '배트 스피드·스윙 길이', gate: eq('batSensor'), source: [], needs: ['swing.batSpeed', 'swing.length'], who: 'bat' },
  { id: 'squaredUp', group: 'batTracking', kind: 'percentile', label: '정타율·블라스트', gate: eq('batSensor'), source: [], needs: ['swing.squaredUp'], who: 'bat' },
  { id: 'attackAngle', group: 'batTracking', kind: 'distribution', label: '어택 앵글·스윙 경로', gate: eq('batSensor'), source: [], needs: ['swing.attackAngle'], who: 'bat' },
  { id: 'mechanics', group: 'pitching', kind: 'timeline', label: '투구 동작 일관성·부상 위험 신호', gate: eq('motionCapture'), source: ['injuries'], needs: ['pitch.armSlotDrift'], who: 'pit' },

  // Scouting reach (scope, not a page): other clubs, amateurs, abroad
  { id: 'amateurBoard', group: 'scouting', kind: 'table', label: '아마추어 측정 기록(컴바인 밖·이전 학년)', gate: eq('showcaseKit'), source: ['combine', 'amateur'], needs: ['amateur.showcase'], who: 'both' },
  { id: 'overseasBoard', group: 'scouting', kind: 'table', label: '해외 리그 선수 추적 기록', gate: eq('globalFeed'), source: ['foreignpool'], needs: ['overseas.tracking'], who: 'both' },
];

export const viewOpen = (v: SavantView, owned: readonly string[]) => v.gate.kind !== 'equipment' || owned.includes(v.gate.id);
