import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PitchFrame } from '../league/pitchfeed';
import type { PlayResult } from '../league/engine/types';
import { NEUTRAL } from '../league/layout';
import { renderer } from './renderer';
import { baseMask, parkFor, RESULT } from './view-model';
import { tracePresentation } from './trace-adapter';
import { fictionalColor } from '../presentation/fictional-labels';
import { displayText, getLocale } from '../i18n/index';
import { localizeField } from './localize-field';
import './field.css';

export function FieldStage({ frame, previous, result, capacity, homeColor, awayColor, speed, playing, nameOf, leftBat }: {
  frame: PitchFrame; previous?: PitchFrame; capacity: number; homeColor: string; awayColor: string; speed: number; playing: boolean;
  result?: PlayResult;
  nameOf: (id: string) => string;
  leftBat: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const locale = getLocale();
  const park = useMemo(() => parkFor(frame.park ?? NEUTRAL, capacity), [frame.park, capacity]);
  // club-content C7 (R5): whether the field is on screen; a play off screen shows its final board without animating.
  const onScreen = useRef(true);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => { onScreen.current = entries.some((e) => e.isIntersecting); });
    io.observe(node);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const r = renderer();
    r.fieldLive.stop();
    try {
      const hit = frame.kind === 'result' ? frame.hit : undefined;
      const trace = frame.trace ? tracePresentation(frame.trace, frame.tracePhase ?? 'before', id => displayText(nameOf(id))) : null;
      node.innerHTML = r.fieldLive.render({
        park, parkId: 0, timeOfDay: 'day', mask: baseMask(frame.bases),
        ball: hit ? { spray: hit.angle, dist: hit.dist, res: result ?? (hit.kind === 'hr' ? 'HR' : hit.out ? 'OUT' : 'HIT') } : null,
        defColor: fictionalColor(frame.top ? homeColor : awayColor), runColor: fictionalColor(frame.top ? awayColor : homeColor),
        defNames: trace?.defNames ?? {}, defIds: trace?.defIds ?? {}, runNames: trace?.runNames ?? {}, runIds: trace?.runIds ?? {},
        batName: displayText(frame.batter), batId: trace?.batter?.id, leftBat,
        showBatter: !!frame.batter && (!frame.trace || frame.tracePhase !== 'after'),
      });
      const resolved = frame.tracePhase === 'after' && (frame.kind === 'result' || frame.kind === 'event');
      const visible = onScreen.current && (typeof document === 'undefined' || !document.hidden);
      if (playing && visible && (hit || (resolved && trace?.canAnimate && (trace.runs.length || trace.batter)))) {
        const event = { k: 'pa', res: result ? RESULT[result] : hit?.kind === 'hr' ? 'HR' : hit?.out ? 'OUT' : 'HIT',
          bs: hit?.angle, bd: hit?.dist, bt: hit?.kind === 'ground' ? 0 : hit?.kind === 'line' ? 1 : 2,
          m: baseMask(previous?.bases ?? []), m2: baseMask(frame.bases) };
        const plan = r.fieldAnim.plan(event, undefined, { leftBat });
        if (plan) {
          // Ball coordinates are the source relay's; runner endpoints and identities are actual recorded actions.
          if (hit) {
            const arc = r.fieldAnim.arcOf(event.bt, hit.dist);
            plan.hit = { spray: hit.angle, dist: hit.dist, type: event.bt, arc, wall: null };
            plan.land = r.fieldAnim.landOf(hit.angle, hit.dist); plan.arc = arc;
          }
          plan.noBall = !hit;
          plan.runs = trace?.runs ?? []; plan.fpos = hit ? trace?.fielder ?? null : null;
          plan.fielderId = trace?.fielderId; plan.fielderName = trace?.fielderName;
          plan.batTo = trace?.batter?.to ?? 0; plan.batName = displayText(frame.batter); plan.showBatter = !!frame.batter;
          plan.batId = trace?.batter?.id; plan.batOut = trace?.batter?.out;
          plan.batSourceFrom = trace?.batter?.sourceFrom; plan.batSourceTo = trace?.batter?.sourceTo;
          r.fieldLive.animate(node, plan, speed * 2.1);
        }
      }
      localizeField(node);
      setError(!node.querySelector('.fLive'));
    } catch (e) {
      setError(true);
      console.error('Match field rendering failed', e);
    }
    return () => r.fieldLive.stop();
  }, [frame, previous, result, park, homeColor, awayColor, speed, playing, nameOf, leftBat, locale]);
  return <div class="match-field" aria-label="카스페나 경기 연출" data-trace={frame.trace ? 'recorded' : 'legacy'} data-trace-segment={frame.trace?.kind ?? 'none'} data-trace-phase={frame.tracePhase ?? 'unknown'}>
    <div ref={root} />
    {error && <p role="status">구장 연출을 표시하지 못했습니다. 점수와 문자 중계는 계속 확인할 수 있습니다.</p>}
    <p class="match-caption">{frame.trace ? '실제 기록의 선수·주자 이동 · 이동 사이의 궤적은 연출' : '이전 저장 기록에는 수비 선수·개별 주자 이동 정보가 없습니다.'}</p>
  </div>;
}
