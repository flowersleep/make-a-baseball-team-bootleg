import { expect, it } from 'vitest';
import { createRendererCacheLifecycle } from '../src/match/renderer-cache';

function harness() {
  const calls: string[] = [];
  const lifecycle = createRendererCacheLifecycle(() => ({
    fieldLive: { stop() { calls.push('stop'); } },
    stadium: { clearCache() { calls.push('images'); } },
    gl3d: { clearTextureCache() { calls.push('webgl-textures'); } },
    stage3d: { clearTextureCache() { calls.push('fallback-textures'); } },
  }), () => calls.push('worker'));
  return { lifecycle, calls };
}
const cleared = ['stop', 'images', 'webgl-textures', 'fallback-textures', 'worker'];

it('retains shared images while another view in the same league is still mounted', () => {
  const { lifecycle, calls } = harness();
  const first = lifecycle.acquire('npb:v3'), second = lifecycle.acquire('npb:v3');
  expect(calls).toEqual(cleared);
  first(); expect(calls).toEqual(cleared);
  second(); expect(calls).toEqual([...cleared, ...cleared]);
  second(); expect(calls).toHaveLength(10);
});

it('releases images and both renderer texture caches across league switches without stale cleanup', () => {
  const { lifecycle, calls } = harness();
  const old = lifecycle.acquire('kbo:2.0.77');
  const current = lifecycle.acquire('npb:v3');
  expect(calls).toEqual([...cleared, ...cleared]);
  old(); expect(calls).toHaveLength(10);
  current(); expect(calls).toEqual([...cleared, ...cleared, ...cleared]);
});

it('treats a profile version change as a new rendering owner and reacquires after unmount', () => {
  const { lifecycle, calls } = harness();
  const old = lifecycle.acquire('npb:v2');
  const next = lifecycle.acquire('npb:v3');
  old(); next();
  const reopened = lifecycle.acquire('npb:v3');
  expect(calls).toHaveLength(20);
  reopened(); expect(calls).toHaveLength(25);
});
