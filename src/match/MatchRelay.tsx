import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LeagueState } from '../league/state';
import { pitchFeed } from '../league/pitchfeed';
import { FASTBALL_LABELS, fastballOf, pitchGrades, repertoire } from '../league/pitches';
import { nationalLog, nationalName } from '../league/nationalgames';
import { markWatched } from '../ui/display';
import { FieldStage } from './FieldStage';
import { PitchSequence } from './PitchSequence';
import { PlaybackControls } from './PlaybackControls';
import { completedPlays, plateStart } from './view-model';
import { t } from '../i18n/index';
import './match.css';

export function MatchRelay({ league, id, away, home, ours, onAt }: {
  league: LeagueState; id: string; away: string; home: string; ours: boolean;
  onAt?: (play: number, done: boolean) => void;
}) {
  const frames = useMemo(() => pitchFeed(league, id) ?? [], [league, id]);
  const nameOf = useMemo(() => (pid: string) => league.players[pid]?.name ?? nationalName(league, pid) ?? '이름 미보관', [league]);
  const [at, setAt] = useState(0), [playing, setPlaying] = useState(true), [speed, setSpeed] = useState(700);
  const end = at >= frames.length - 1;
  useEffect(() => { setAt(0); setPlaying(true); }, [id]);
  useEffect(() => {
    if (end) { if (ours) markWatched(id); return; }
    if (!playing) return;
    const frame = frames[at];
    const delay = frame?.kind === 'result' || frame?.kind === 'event' ? speed * 2.2 : frame?.kind === 'up' || frame?.kind === 'change' ? speed * 1.3 : speed;
    const timer = setTimeout(() => setAt(n => Math.min(frames.length - 1, n + 1)), delay);
    return () => clearTimeout(timer);
  }, [at, playing, speed, frames, end, ours, id]);
  useEffect(() => { if (frames.length) onAt?.(completedPlays(frames, at), end); }, [at, frames, end]);
  const f = frames[at];
  if (!f) return <p>이 경기에는 보관된 중계 기록이 없습니다.</p>;
  const box = league.boxes?.[id], homeTeam = league.teams.find(t => t.id === box?.home), awayTeam = league.teams.find(t => t.id === box?.away);
  const start = plateStart(frames, at), current = frames.slice(start, at + 1);
  const pa = (league.pbp?.[id] ?? nationalLog(league, id))?.[f.play];
  const defense = f.tracePhase === 'after' ? f.trace?.defenseAfter ?? f.trace?.defense : f.trace?.defense;
  const pitcherId = defense?.find(p => p.pos === 'P')?.id ?? (pa && (pa.k === 'pa' || pa.k === 'pitch') ? pa.p : undefined);
  const pitcher = pitcherId ? league.players[pitcherId] : undefined;
  const batter = pa?.k === 'pa' ? league.players[pa.b] : undefined;
  const leftBat = batter?.bats === '좌' || (batter?.bats === '양' && pitcher?.throws === '우');
  const grades = pitcher ? pitchGrades(pitcher) : [];
  const fastShare = pitcher ? Math.max(0, 1 - repertoire(pitcher).reduce((n, p) => n + p.usage, 0)) : 0;
  const seekNext = (test: (n: number) => boolean) => {
    const n = frames.findIndex((_, i) => i > at && test(i)); setAt(n < 0 ? frames.length - 1 : n);
  };
  return <section class="match-port" data-match-renderer="kaspena" data-trace={frames.some(frame => !!frame.trace) ? 'recorded' : 'legacy'} aria-label="경기 중계">
    <header class="match-head">
      <div><span class="match-kicker">MAKE A BASEBALL TEAM</span><h3>경기 중계</h3></div>
      <span class="match-provenance">중계용 재구성</span>
    </header>
    <p class="match-disclosure">투구별 중계는 경기 결과에 맞춘 재구성입니다.</p>
    <div class="match-scoreboard">
      <div class="match-team" style={{ '--club-color': awayTeam?.color ?? '#88baff' }}><span>{t('port.match.away')}</span><strong>{away}</strong><b>{f.score[0]}</b></div>
      <div class="match-inning"><strong>{end ? t('port.match.final') : t(f.top ? 'port.match.top' : 'port.match.bottom', { inning: f.inning })}</strong><span>{end ? t('port.match.final') : t('port.match.playing')}</span></div>
      <div class="match-team home" style={{ '--club-color': homeTeam?.color ?? '#f0c16b' }}><b>{f.score[1]}</b><strong>{home}</strong><span>{t('port.match.home')}</span></div>
    </div>
    <div class="match-count-line">
      {([['B', f.balls, 3], ['S', f.strikes, 2], ['O', f.outs, 2]] as const).map(([label, n, max]) => <span class={`match-lamps ${label}`} aria-label={`${label} ${n}`}>
        <b>{label}</b>{Array.from({ length: max }, (_, i) => <i class={i < n ? 'on' : ''} aria-hidden="true" />)}
      </span>)}
      <span class="match-occupancy">{t('port.match.occupancy', { bases: f.bases.map((on, n) => on ? t('port.match.base', { base: n + 1 }) : '').filter(Boolean).join(' · ') || t('port.match.emptyBases') })}</span>
    </div>
    <div class="match-layout">
      <main class="match-main">
        <FieldStage frame={f} previous={frames[Math.max(0, start)]} result={f.kind === 'result' && pa?.k === 'pa' ? pa.res : undefined} capacity={homeTeam?.stadium.capacity ?? 30000}
          homeColor={homeTeam?.color ?? '#f0c16b'} awayColor={awayTeam?.color ?? '#88baff'} speed={speed} playing={playing} nameOf={nameOf} leftBat={leftBat} />
        <div class={`match-play-caption match-kind-${f.kind}`} aria-live="polite"><span>{f.kind === 'talk' ? '해설' : f.kind === 'result' ? '타석 결과' : '중계'}</span><p>{f.text}</p></div>

      </main>
      <aside class="match-side"><PitchSequence frames={current} />
        <div class="match-duel"><div><span>투수</span><strong>{f.pitcher || '—'}</strong></div><div><span>타자</span><strong>{f.batter || '—'}</strong></div></div>
        {pitcher && <div class="match-arsenal" aria-label="원본 보유 구종"><span>보유 구종</span>
          {fastShare > 0 && <span class="match-pitch-chip">{FASTBALL_LABELS[fastballOf(pitcher)]} <small>{Math.round(fastShare * 100)}%</small></span>}
          {grades.map(p => <span class="match-pitch-chip" key={p.type}>{p.label} <small>{Math.round(p.usage * 100)}%</small></span>)}
        </div>}
      </aside>
    </div>
    <PlaybackControls at={at} count={frames.length} playing={playing} speed={speed} setAt={setAt} setPlaying={setPlaying} setSpeed={setSpeed}
      nextAtBat={() => seekNext(n => frames[n]!.kind === 'up' || frames[n]!.kind === 'change')}
      nextHalf={() => seekNext(n => frames[n]!.half !== f.half)} />
    <details class="match-log"><summary>{t('port.match.logCount', { count: at + 1 })}</summary><ol reversed>
      {frames.slice(0, at + 1).reverse().map((x, i) => <li key={i} class={`match-log-kind-${x.kind}`}><span>{x.half}</span> {x.text}</li>)}
    </ol></details>
  </section>;
}
