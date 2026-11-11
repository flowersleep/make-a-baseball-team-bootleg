import type { PitchFrame } from '../league/pitchfeed';
import { CALL_LABEL } from './view-model';
import { t } from '../i18n';

/** Kaspena's count / pitch / location / result board, using unquantized source relay coordinates. */
export interface PitchSequenceLabels { count: (count: number) => string; numberHeader: string }

export function PitchSequence({ frames, labels }: { frames: PitchFrame[]; labels?: PitchSequenceLabels }) {
  const pitches = frames.filter((f) => f.kind === 'pitch' && f.loc);
  return <section class="match-pitches" aria-label="타석 배합">
    <div class="match-section-title"><h3>배합</h3><span>{labels ? labels.count(pitches.length) : t('port.content.relay.pitchCount', { count: pitches.length })}</span></div>
    <svg class="match-zone" viewBox="0 0 200 190" role="img" aria-label="포수 시점 투구 위치 — 중계용 재구성">
      <rect x="20" y="10" width="160" height="160" class="mz-out" />
      <rect x="60" y="50" width="80" height="80" class="mz-in" />
      {[1, 2].map(n => <g key={n}>
        <path d={`M${60 + n * 80 / 3},50V130 M60,${50 + n * 80 / 3}H140`} class="mz-grid" />
      </g>)}
      <path d="M87 177H113V181L100 188L87 181Z" class="mz-plate" />
      {pitches.map((f, i) => {
        const p = f.loc!, x = 100 + Math.max(-1.9, Math.min(1.9, p.x)) * 40,
          y = 90 - Math.max(-1.9, Math.min(1.9, p.y)) * 40;
        return <g key={i} class={`mz-dot ${p.call}${i === pitches.length - 1 ? ' latest' : ''}`}>
          <circle cx={x} cy={y} r={9} /><text x={x} y={y + 3.5}>{i + 1}</text>
        </g>;
      })}
    </svg>
    <div class="match-sequence-scroll">
      <table class="match-sequence"><thead><tr><th>{labels?.numberHeader ?? t('port.content.relay.pitchNumber')}</th><th>B-S</th><th>구종</th><th>구속</th><th>결과</th></tr></thead>
        <tbody>{pitches.map((f, i) => <tr key={i} class={i === pitches.length - 1 ? 'current' : ''}>
          <td>{i + 1}</td><td>{f.countBefore ? `${f.countBefore.balls}-${f.countBefore.strikes}` : '—'}</td>
          <td>{f.pitch?.label ?? '—'}</td><td>{f.pitch?.velocity != null ? `${f.pitch.velocity}` : '—'}</td>
          <td>{CALL_LABEL[f.loc!.call]}</td>
        </tr>)}</tbody>
      </table>
      {!pitches.length && <p class="match-empty">타석이 시작되면 투구 순서가 표시됩니다.</p>}
    </div>
    <p class="match-caption">포수 시점 · km/h · 실제 투구 기록이 아닌 중계용 재구성</p>
  </section>;
}
