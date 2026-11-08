import type { PitchFrame } from '../league/pitchfeed';
import type { Tracking } from '../league/tracking';
import { t } from '../i18n';

/** A schematic from the already displayed repertoire and reconstructed target, never a measured flight path. */
export function pitchCurve(frame: PitchFrame, tracking: Tracking): string | null {
  if (!frame.loc || !frame.pitch) return null;
  const shape = tracking.pitches.find(p => p.type === frame.pitch!.type) ??
    (frame.pitch.type === '4SFB' ? tracking.pitches.find(p => p.type === 'FB') : undefined);
  if (!shape) return null;
  const x = 100 + Math.max(-1.9, Math.min(1.9, frame.loc.x)) * 35;
  const y = 115 - Math.max(-1.9, Math.min(1.9, frame.loc.y)) * 20;
  return `M100 8 C100 40 ${x - shape.horizontal * 0.5} ${y - 24 - shape.vertical * 0.35} ${x} ${y}`;
}
export function PitchTrails({ frames, tracking }: { frames: PitchFrame[]; tracking: Tracking | null }) {
  if (!tracking) return null;
  const pitches = frames.filter(f => f.kind === 'pitch' && f.loc).slice(-2);
  const curves = pitches.map(f => ({ path: pitchCurve(f, tracking), name: f.pitch!.label })).filter(c => c.path);
  if (!curves.length) return null;
  return <figure class="match-tunnel">
    <svg viewBox="0 0 200 160" role="img" aria-label={t('port.content.relay.trajectory')}>
      <rect x="65" y="95" width="70" height="40" fill="none" stroke="var(--rule)" />
      {curves.map((curve, i) => <path d={curve.path!} stroke={i === curves.length - 1 ? 'var(--accent)' : 'var(--muted, #888)'} stroke-dasharray={i === curves.length - 1 ? undefined : '4 4'} />)}
    </svg>
    <figcaption class="match-caption">{curves.map(c => c.name).join(' / ')} · {t('port.content.relay.trajectory')}</figcaption>
  </figure>;
}
