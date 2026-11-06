export function PlaybackControls({ at, count, playing, speed, setPlaying, setAt, setSpeed, nextAtBat, nextHalf }: {
  at: number; count: number; playing: boolean; speed: number;
  setPlaying: (value: boolean) => void; setAt: (value: number) => void; setSpeed: (value: number) => void;
  nextAtBat: () => void; nextHalf: () => void;
}) {
  const end = at >= count - 1;
  return <div class="match-controls">
    <div class="match-buttons">
      <button type="button" onClick={() => { if (end) setAt(0); setPlaying(!playing || end); }} aria-pressed={playing && !end}>
        {end ? '다시 재생' : playing ? '일시 정지' : '재생'}
      </button>
      <button type="button" onClick={() => { setPlaying(false); setAt(0); }} disabled={!at}>처음</button>
      <button type="button" onClick={() => { setPlaying(false); setAt(Math.min(count - 1, at + 1)); }} disabled={end}>다음 장면</button>
      <button type="button" onClick={nextAtBat} disabled={end}>다음 타석</button>
      <button type="button" onClick={nextHalf} disabled={end}>다음 이닝</button>
      <button type="button" onClick={() => { setPlaying(false); setAt(count - 1); }} disabled={end}>경기 끝</button>
      <label>속도 <select value={speed} onChange={e => setSpeed(Number(e.currentTarget.value))}>
        <option value={1400}>느리게</option><option value={700}>보통</option><option value={250}>빠르게</option>
      </select></label>
    </div>
    <label class="match-seek">중계 위치 <input aria-label="중계 위치" type="range" min="0" max={Math.max(0, count - 1)} value={at}
      onInput={e => { setPlaying(false); setAt(Number(e.currentTarget.value)); }} /><span>{at + 1} / {count}</span></label>
  </div>;
}
