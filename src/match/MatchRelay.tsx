import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LeagueState } from '../league/state';
import { pitchFeed } from '../league/pitchfeed';
import { FASTBALL_LABELS, fastballOf, pitchGrades, repertoire } from '../league/pitches';
import { nationalLog, nationalName } from '../league/nationalgames';
import { markWatched } from '../ui/display';
import { FieldStage } from './FieldStage';
import { PitchSequence } from './PitchSequence';
import { PlaybackControls } from './PlaybackControls';
import { completedPlays, plateStart } from './view-model';
import { displayText, getLocale, t } from '../i18n/index';
import { withEra } from '../league/era';
import { relayDomesticBox, relayFacts, relayPitchState, relayRendererContext, relayText } from './relay-context';
import { relayFrameText, relayPitchLabels, relayTeamLabel } from './relay-display';
import './match.css';
import { STEAM_DISTRIBUTION } from '../core/distribution';
import { useRelayQuality, relaySize, type RelayCamera } from './quality';
import { renderer } from './renderer';
import { parkFor } from './view-model';
import { layoutOf } from '../league/layout';
import { PitchTrails } from './PitchTrails';
import { trackingOf } from '../league/tracking';

export function MatchRelay({ league, id, away, home, ours, onAt, initialPlay }: {
  league: LeagueState; id: string; away: string; home: string; ours: boolean;
  onAt?: (play: number, done: boolean) => void;
  initialPlay?: number;
}) {
  const rendererContext = useMemo(() => relayRendererContext(league), [league.league, league.leagueVersion]);
  const frames = useMemo(() => (league.league === 'npb' ? withEra(league, () => pitchFeed(relayPitchState(league, id), id)) : pitchFeed(league, id)) ?? [], [league, id]);
  const nameOf = useMemo(() => (pid: string) => league.players[pid]?.name ?? nationalName(league, pid) ?? '이름 미보관', [league]);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(true), [speed, setSpeed] = useState(700);
  const end = at >= frames.length - 1;
  const root = useRef<HTMLElement>(null), quality = useRelayQuality();
  const [camera, setCamera] = useState<RelayCamera>('lineup');
  const [visible, setVisible] = useState(true);
  const numberOf = useMemo(() => (pid: string) => league.players[pid]?.number, [league]);
  useEffect(() => {
    let onScreen = true;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => { onScreen = entries.some(e => e.isIntersecting); update(); });
    if (root.current) observer?.observe(root.current);
    document.addEventListener('visibilitychange', update); update();
    return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);
  // Prebake only the next known recorded game: its attendance is already a fact, not a prediction.
  useEffect(() => {
    if (STEAM_DISTRIBUTION || !visible || !end || typeof requestIdleCallback === 'undefined') return;
    const current = league.boxes?.[id]; if (!current) return;
    const next = Object.values(league.boxes || {}).filter(b => b.date > current.date &&
      (b.home === league.user?.teamId || b.away === league.user?.teamId)).sort((a, b) => a.date.localeCompare(b.date))[0];
    const team = next && league.teams.find(t => t.id === next.home); if (!team) return;
    const idle = requestIdleCallback(() => { void renderer().stadium.requestPark({ park: parkFor(layoutOf(team), team.stadium.capacity),
      parkId: 0, timeOfDay: 'day', cam: camera, quality, crowd: next.att == null ? undefined : Math.round(Math.min(1, next.att / team.stadium.capacity) * 4),
      ...relaySize(Math.min(1000, innerWidth < 600 ? innerWidth - 64 : innerWidth * 0.65), quality) }); });
    return () => cancelIdleCallback(idle);
  }, [end, visible, id, league, camera, quality]);
  useEffect(() => { setAt(initialPlay===undefined?0:Math.max(0,frames.findIndex(f=>f.play===initialPlay))); setPlaying(initialPlay===undefined); }, [id,initialPlay]);
  useEffect(() => {
    if (end) { if (ours) markWatched(id); return; }
    if (!playing || !visible) return;
    const frame = frames[at];
    const delay = frame?.kind === 'result' || frame?.kind === 'event' ? speed * 2.2 : frame?.kind === 'up' || frame?.kind === 'change' ? speed * 1.3 : speed;
    const timer = setTimeout(() => setAt(n => Math.min(frames.length - 1, n + 1)), delay);
    return () => clearTimeout(timer);
  }, [at, playing, speed, frames, end, ours, id, visible]);
  useEffect(() => { if (frames.length) onAt?.(completedPlays(frames, at), end); }, [at, frames, end]);
  const f = frames[at];
  if (!f) return <p>이 경기에는 보관된 중계 기록이 없습니다.</p>;
  const box = league.league === 'npb' ? relayDomesticBox(league, id) : league.boxes?.[id], homeTeam = league.teams.find(t => t.id === box?.home), awayTeam = league.teams.find(t => t.id === box?.away);
  const start = plateStart(frames, at), current = frames.slice(start, at + 1);
  const pa = (league.pbp?.[id] ?? nationalLog(league, id))?.[f.play];
  const defense = f.tracePhase === 'after' ? f.trace?.defenseAfter ?? f.trace?.defense : f.trace?.defense;
  const pitcherId = defense?.find(p => p.pos === 'P')?.id ?? (pa && (pa.k === 'pa' || pa.k === 'pitch') ? pa.p : undefined);
  const pitcher = pitcherId ? league.players[pitcherId] : undefined;
  const batter = pa?.k === 'pa' ? league.players[pa.b] : undefined;
  const leftBat = batter?.bats === '좌' || (batter?.bats === '양' && pitcher?.throws === '우');
  const facts = relayFacts(league, id, f, end), locale = getLocale();
  const finalLabel = facts.terminal ? relayText(facts.terminal, locale) : t('port.match.final');
  const shownFrameText = (frame: (typeof frames)[number]) => relayFrameText(league, id, frame, locale, (pid) => displayText(nameOf(pid)));
  const grades = pitcher ? pitchGrades(pitcher) : [];
  const fastShare = pitcher ? Math.max(0, 1 - repertoire(pitcher).reduce((n, p) => n + p.usage, 0)) : 0;
  const seekNext = (test: (n: number) => boolean) => {
    const n = frames.findIndex((_, i) => i > at && test(i)); setAt(n < 0 ? frames.length - 1 : n);
  };
  return <section ref={root} class="match-port" data-visible={visible ? "true" : "false"} data-match-renderer={STEAM_DISTRIBUTION ? 'text' : 'kaspena'} data-trace={frames.some(frame => !!frame.trace) ? 'recorded' : 'legacy'} aria-label="경기 중계">
    <header class="match-head">
      <div><span class="match-kicker">MAKE A BASEBALL TEAM</span><h3>경기 중계</h3></div>
      <span class="match-provenance">중계용 재구성</span>
    </header>
    <div class="match-notes">
    <p class="match-disclosure">투구별 중계는 경기 결과에 맞춘 재구성입니다.</p>
    {facts.currentParkOnly && <p class="match-disclosure">{relayText('currentPark', locale)}</p>}
    {facts.advantage && <p class="match-disclosure">{relayText('advantage', locale, { team: relayTeamLabel(league, facts.advantage.teamId, locale), wins: facts.advantage.wins })}</p>}
    {facts.placed?.map(runner => <p class="match-disclosure" key={`${runner.id}-${runner.base}`}>{relayText('placed', locale, { name: displayText(nameOf(runner.id)), base: runner.base })}</p>)}
    {facts.pitcherAtBat && <p class="match-disclosure">{relayText('pitcherAtBat', locale, { name: displayText(nameOf(facts.pitcherAtBat)) })}</p>}
    </div>
    <div class="match-scoreboard">
      <div class="match-team" style={{ '--club-color': awayTeam?.color ?? '#88baff' }}><span>{t('port.match.away')}</span><strong>{away}</strong><b>{f.score[0]}</b></div>
      <div class="match-inning"><strong>{end ? finalLabel : t(f.top ? 'port.match.top' : 'port.match.bottom', { inning: f.inning })}</strong><span>{end ? finalLabel : t('port.match.playing')}</span></div>
      <div class="match-team home" style={{ '--club-color': homeTeam?.color ?? '#f0c16b' }}><b>{f.score[1]}</b><strong>{home}</strong><span>{t('port.match.home')}</span></div>
    </div>
    <div class="match-count-line">
      {([['B', f.balls, 3], ['S', f.strikes, 2], ['O', f.outs, 2]] as const).map(([label, n, max]) => <span class={`match-lamps ${label}`} aria-label={`${label} ${n}`}>
        <b>{label}</b>{Array.from({ length: max }, (_, i) => <i class={i < n ? 'on' : ''} aria-hidden="true" />)}
      </span>)}
      <span class="match-occupancy">{t('port.match.occupancy', { bases: f.bases.map((on, n) => on ? t('port.match.base', { base: n + 1 }) : '').filter(Boolean).join(' · ') || t('port.match.emptyBases') })}</span>
    </div>
    {!STEAM_DISTRIBUTION && <div class="match-camera-controls"><label>{t('port.content.relay.camera')} <select value={camera} onChange={e => setCamera(e.currentTarget.value as RelayCamera)}>
      {(['lineup', 'centerfield', 'infield'] as const).map(view => <option value={view}>{t(`port.content.relay.camera.${view}`)}</option>)}
    </select></label></div>}
    <div class="match-layout">
      <main class="match-main" data-rain={box?.called && f.inning >= box.called ? "recorded" : undefined}>
        <FieldStage leagueIdentity={rendererContext.identity} fallbackLayout={rendererContext.fallbackLayout} frame={f} previous={frames[Math.max(0, start)]} result={f.kind === 'result' && pa?.k === 'pa' ? pa.res : undefined} capacity={homeTeam?.stadium.capacity ?? 30000}
          homeColor={homeTeam?.color ?? '#f0c16b'} awayColor={awayTeam?.color ?? '#88baff'} speed={speed} playing={playing && visible} nameOf={nameOf} leftBat={leftBat} camera={camera} quality={quality} numberOf={numberOf} crowd={box?.att == null ? undefined : Math.round(Math.min(1, box.att / (homeTeam?.stadium.capacity ?? 30000)) * 4)} />
        <div class={`match-play-caption match-kind-${f.kind}`} aria-live="polite"><span>{f.kind === 'talk' ? '해설' : f.kind === 'result' ? '타석 결과' : '중계'}</span><p>{shownFrameText(f)}</p></div>

      </main>
      <aside class="match-side"><PitchSequence frames={current} labels={league.league === 'npb' ? relayPitchLabels(locale) : undefined} /><PitchTrails frames={current} tracking={pitcher ? trackingOf(pitcher) : null} />
        <div class="match-duel"><div><span>투수</span><strong>{f.pitcher || '—'}</strong></div><div><span>타자</span><strong>{f.batter || '—'}</strong></div></div>
        {pitcher && <div class="match-arsenal" aria-label="원본 보유 구종"><span>보유 구종</span>
          {fastShare > 0 && <span class="match-pitch-chip">{FASTBALL_LABELS[fastballOf(pitcher)]} <small>{Math.round(fastShare * 100)}%</small></span>}
          {grades.map(p => <span class="match-pitch-chip" key={p.type}>{p.label} <small>{Math.round(p.usage * 100)}%</small></span>)}
        </div>}
      </aside>
    </div>
    <p class="match-season-strip">{batter && league.lines[batter.id]?.bat ? t('port.content.relay.seasonLine', {
      name: batter.name, year: league.year, average: league.lines[batter.id]!.bat!.ab ? (league.lines[batter.id]!.bat!.h / league.lines[batter.id]!.bat!.ab).toFixed(3) : '.000',
      hr: league.lines[batter.id]!.bat!.hr, rbi: league.lines[batter.id]!.bat!.rbi,
    }) : ' '}</p>
    <PlaybackControls at={at} count={frames.length} playing={playing} speed={speed} setAt={setAt} setPlaying={setPlaying} setSpeed={setSpeed}
      nextAtBat={() => seekNext(n => frames[n]!.kind === 'up' || frames[n]!.kind === 'change')}
      nextHalf={() => seekNext(n => frames[n]!.half !== f.half)} />
    <details class="match-log"><summary>{t('port.match.logCount', { count: at + 1 })}</summary><ol reversed>
      {frames.slice(0, at + 1).reverse().map((x, i) => <li key={i} class={`match-log-kind-${x.kind}`}><span>{x.half}</span> {shownFrameText(x)}</li>)}
    </ol></details>
  </section>;
}
