/* 2.0.78 (club-content C2a): the extra Savant cards — batted-ball profile, expected against actual, release and
   extension, velocity spread, the last ten games and the league leaderboard (league/savant-extra.ts). */
import { displayText, t } from '../i18n/index';
import { useState } from 'preact/hooks';
import { battedProfileOf, expectedBySeason, lastGames, leaderboard, leaderKeys, releaseOf, veloCurvesOf } from '../league/savant-extra';
import type { PercentileKey } from '../league/savant';
import type { LeagueState } from '../league/state';
import { shortName } from '../league/views';

const three = (x: number) => x.toFixed(3).replace(/^0/, '');
const none = () => <p class="muted small">{t('port.content.savant.ui.noData')}</p>;

/** Count aggregates are not in old saves. Reconstructed relay pitches are not measurements. */
export function CountDataUnavailable() {
  return <p class="muted small" role="status">{t('port.content.savant.ui.countUnavailable')}</p>;
}

/** Bars with the league's average as a tick. */
export function BattedProfileCard({ league, id, pitcher }: { league: LeagueState; id: string; pitcher: boolean }) {
  const b = battedProfileOf(league, id, pitcher);
  if (!b) return none();
  const row = (key: string, pct: number, lg: number) => (
    <li key={key}>
      <span class="savant-label">{t(`port.content.savant.ui.${key}` as 'port.content.savant.ui.gb')}</span>
      <span class="savant-track" role="img" aria-label={`${t(`port.content.savant.ui.${key}` as 'port.content.savant.ui.gb')} ${pct}%`}>
        <span class="savant-fill" style={{ width: `${Math.min(100, pct * 1.6)}%`, background: 'var(--accent, #1f6fb2)' }} />
        <span style={{ position: 'absolute', left: `${Math.min(100, lg * 1.6)}%`, top: '-3px', bottom: '-3px', width: '2px', background: 'var(--muted, #888)' }} />
      </span>
      <span class="savant-value num">{pct.toFixed(1)}%</span>
    </li>
  );
  return (
    <div>
      <ul class="savant-bars">{b.kinds.map((k) => row(k.key, k.pct, k.league))}</ul>
      <ul class="savant-bars" style={{ marginTop: '8px' }}>{b.dirs.map((k) => row(k.key, k.pct, k.league))}</ul>
      <p class="muted small">{t('port.content.savant.ui.battedNote', { n: b.n })}</p>
    </div>
  );
}

/** wOBA and xwOBA by season, side by side. */
export function ExpectedCard({ league, id }: { league: LeagueState; id: string }) {
  const p = league.players[id];
  const rows = p ? expectedBySeason(league, p) : [];
  if (!rows.length) return none();
  const max = Math.max(0.45, ...rows.flatMap((r) => [r.woba, r.xwoba]));
  const W = 300, H = 150, bw = Math.min(16, (W - 40) / rows.length / 2 - 2);
  const y = (v: number) => H - 20 - (v / max) * (H - 34);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={rows.map((r) => `${r.year} wOBA ${three(r.woba)} xwOBA ${three(r.xwoba)}`).join(', ')}>
        {[0.3, 0.4].filter((v) => v < max).map((v) => (
          <g key={v}>
            <line x1={30} x2={W} y1={y(v)} y2={y(v)} stroke="var(--rule)" stroke-dasharray="3 3" />
            <text x={2} y={y(v) + 4} font-size="10" fill="currentColor">{three(v)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const x = 36 + i * ((W - 40) / rows.length);
          return (
            <g key={r.year}>
              <rect x={x} y={y(r.woba)} width={bw} height={H - 20 - y(r.woba)} fill="var(--accent, #1f6fb2)" />
              <rect x={x + bw + 2} y={y(r.xwoba)} width={bw} height={H - 20 - y(r.xwoba)} fill="var(--muted, #999)" />
              <text x={x + bw} y={H - 6} text-anchor="middle" font-size="10" fill="currentColor">{r.current ? `'${String(r.year).slice(2)}*` : `'${String(r.year).slice(2)}`}</text>
            </g>
          );
        })}
      </svg>
      <figcaption class="small">
        <span class="spray-key"><span class="spray-swatch" style={{ background: 'var(--accent, #1f6fb2)' }} /> {t('port.content.savant.ui.actual')}</span>{' '}
        <span class="spray-key"><span class="spray-swatch" style={{ background: 'var(--muted, #999)' }} /> xwOBA</span>
        <span class="muted"> {t('port.content.savant.ui.expectedNote')}</span>
      </figcaption>
    </figure>
  );
}

export function ReleaseCardView({ league, id }: { league: LeagueState; id: string }) {
  const p = league.players[id];
  const r = p ? releaseOf(league, p) : null;
  if (!r) return none();
  const xmax = Math.max(2.4, r.extension + 0.2, r.league.extension + 0.2), ymax = Math.max(2.4, r.release + 0.2, r.league.release + 0.2);
  const px = (v: number) => 42 + v / xmax * 250, py = (v: number) => 134 - v / ymax * 112;
  const item = (label: string, value: string, avg?: string) => (
    <div>
      <dt class="small muted">{label}</dt>
      <dd style={{ margin: 0, fontSize: '18px', fontFamily: 'var(--game-number-font)', fontVariantNumeric: 'tabular-nums' }}>{value}</dd>
      {avg && <dd class="small muted" style={{ margin: 0 }}>{t('port.content.savant.ui.leagueAvg', { value: avg })}</dd>}
    </div>
  );
  return (
    <div>
      <figure>
        <svg viewBox="0 0 320 160" role="img" aria-label={t('port.content.savant.ui.releasePlot')}>
          {[ymax / 3, ymax * 2 / 3, ymax].map(height => <g key={height}>
            <line x1="42" x2="302" y1={py(height)} y2={py(height)} stroke="var(--rule)" />
            <text x="5" y={py(height) + 4} font-size="10" fill="currentColor">{height.toFixed(1)}m</text>
          </g>)}
          {[xmax / 3, xmax * 2 / 3, xmax].map(extension => <text key={extension} x={px(extension)} y="151" text-anchor="middle" font-size="10" fill="currentColor">{extension.toFixed(1)}m</text>)}
          <circle cx={px(r.league.extension)} cy={py(r.league.release)} r="7" fill="none" stroke="var(--muted, #888)" stroke-width="2" />
          <circle cx={px(r.extension)} cy={py(r.release)} r="5" fill="var(--accent, #1f6fb2)" />
        </svg>
        <figcaption class="small muted">{t('port.content.savant.ui.releasePlot')}</figcaption>
      </figure>
      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '10px', margin: 0 }}>
        {item(t('port.content.savant.ui.releaseHeight'), `${r.release.toFixed(2)}m`, `${r.league.release.toFixed(2)}m`)}
        {item(t('port.content.savant.ui.extension'), `${r.extension.toFixed(2)}m`, `${r.league.extension.toFixed(2)}m`)}
        {item(t('port.content.savant.ui.armAngle'), `${r.angle}°`)}
        {item(t('port.content.savant.ui.velo'), `${r.velo}km/h`)}
        {item(t('port.content.savant.ui.perceived'), `${r.perceived}km/h`)}
      </dl>
      <p class="muted small">{t('port.content.savant.ui.releaseNote')}</p>
    </div>
  );
}

/** Normal curves around each pitch's average velocity. */
export function VeloDistributionCard({ league, id, colour, name }: { league: LeagueState; id: string; colour: (type: string) => string; name: (type: string) => string }) {
  const p = league.players[id];
  const curves = p ? veloCurvesOf(p) : [];
  if (!curves.length) return none();
  const lo = Math.floor(Math.min(...curves.map((c) => c.mean - 3 * c.sd)) / 5) * 5;
  const hi = Math.ceil(Math.max(...curves.map((c) => c.mean + 3 * c.sd)) / 5) * 5;
  const W = 300, H = 140;
  const x = (v: number) => 10 + ((v - lo) / (hi - lo)) * (W - 20);
  const peak = Math.max(...curves.map((c) => c.usage / c.sd));
  const y = (d: number) => H - 22 - (d / peak) * (H - 40);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={curves.map((c) => `${name(c.type)} ${c.mean}km/h`).join(', ')}>
        {Array.from({ length: Math.floor((hi - lo) / 10) + 1 }, (_, i) => lo + i * 10).map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={10} y2={H - 22} stroke="var(--rule)" stroke-width="0.6" />
            <text x={x(v)} y={H - 8} text-anchor="middle" font-size="10" fill="currentColor">{v}</text>
          </g>
        ))}
        {curves.map((c) => {
          const pts = Array.from({ length: 41 }, (_, i) => {
            const v = c.mean - 3 * c.sd + (i / 40) * 6 * c.sd;
            const d = (c.usage / c.sd) * Math.exp(-((v - c.mean) ** 2) / (2 * c.sd * c.sd));
            return `${x(v).toFixed(1)},${y(d).toFixed(1)}`;
          });
          return <polygon key={c.type} points={`${x(c.mean - 3 * c.sd).toFixed(1)},${H - 22} ${pts.join(' ')} ${x(c.mean + 3 * c.sd).toFixed(1)},${H - 22}`} fill={colour(c.type)} fill-opacity="0.45" stroke={colour(c.type)} stroke-width="1.2" />;
        })}
      </svg>
      <figcaption class="small">
        {curves.map((c) => (
          <span key={c.type} class="spray-key">
            <span class="spray-swatch" style={{ background: colour(c.type) }} /> {name(c.type)} <span class="num">{c.mean}</span>
          </span>
        ))}
        <span class="muted"> {t('port.content.savant.ui.veloNote')}</span>
      </figcaption>
    </figure>
  );
}

export function LastGamesCard({ league, id }: { league: LeagueState; id: string }) {
  const rows = lastGames(league, id);
  if (!rows.length) return none();
  const W = 300, H = 120, max = Math.max(0.8, ...rows.map((r) => r.woba ?? 0));
  const step = (W - 20) / rows.length;
  const y = (v: number) => H - 16 - (v / max) * (H - 30);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={rows.map((r) => `${r.date} ${r.woba == null ? '-' : three(r.woba)}`).join(', ')}>
        <line x1={10} x2={W - 10} y1={y(0.32)} y2={y(0.32)} stroke="var(--rule)" stroke-dasharray="3 3" />
        {rows.map((r, i) => (r.woba == null ? null : <rect key={i} x={10 + i * step + 2} y={y(r.woba)} width={step - 4} height={H - 16 - y(r.woba)} fill="var(--accent, #1f6fb2)" fill-opacity="0.35" />))}
        <polyline points={rows.map((r, i) => `${(10 + i * step + step / 2).toFixed(1)},${y(r.running).toFixed(1)}`).join(' ')} fill="none" stroke="var(--accent, #1f6fb2)" stroke-width="2" />
        {rows.map((r, i) => <text key={`d${i}`} x={10 + i * step + step / 2} y={H - 3} text-anchor="middle" font-size="9" fill="currentColor">{r.date.slice(5).replace('-', '/')}</text>)}
      </svg>
      <figcaption class="small muted">{t('port.content.savant.ui.lastGamesNote')}</figcaption>
    </figure>
  );
}

/** The league's regulars on one measure: the top ten and this player. */
export function LeaderboardCard({ league, id, pitcher, label, onPlayer }: { league: LeagueState; id: string; pitcher: boolean; label: (key: PercentileKey) => string; onPlayer?: (id: string) => void }) {
  const keys = leaderKeys(pitcher);
  const [key, setKey] = useState<PercentileKey>(keys[0]!);
  const rows = leaderboard(league, keys.includes(key) ? key : keys[0]!, pitcher);
  if (!rows.length) return none();
  const shown = rows.filter((r) => r.rank <= 10 || r.id === id);
  return (
    <div>
      <label class="small">
        {t('port.content.savant.ui.metric')}{' '}
        <select id={`leader-${pitcher ? 'p' : 'b'}`} value={key} onChange={(e) => setKey((e.target as HTMLSelectElement).value as PercentileKey)}>
          {keys.map((k) => (
            <option key={k} value={k}>{label(k)}</option>
          ))}
        </select>
      </label>
      <div class="table-wrap">
        <table class="record-table small">
          <thead>
            <tr>
              <th class="num">{t('port.content.savant.ui.rank')}</th>
              <th>{t('port.content.savant.ui.player')}</th>
              <th>{t('port.content.savant.ui.club')}</th>
              <th class="num">{t('port.content.savant.ui.value')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} class={r.id === id ? 'good' : undefined}>
                <td class="num">{r.rank}</td>
                <td>{onPlayer ? <button type="button" class="link" onClick={() => onPlayer(r.id)}>{league.players[r.id]?.name ?? '?'}</button> : league.players[r.id]?.name ?? '?'}</td>
                <td>{displayText(shortName(league, r.teamId))}</td>
                <td class="num">{r.shown}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted small">{t('port.content.savant.ui.leaderNote')}</p>
    </div>
  );
}
