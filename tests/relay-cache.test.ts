import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { resolveQuality, relaySize } from '../src/match/quality';

function stadium() {
  const made: string[] = [], revoked: string[] = [];
  let meshes = 0;
  const P: any = {
    parkBuild: { shapeOf: (park: any) => park.shape || {}, camParams: (cam: string) => ({ cam }) },
    parkMesh: { build: (shape: any) => { meshes++; return { shape, cam: null }; } },
  };
  runInNewContext(readFileSync(new URL('../src/match/vendor/stadium.js', import.meta.url), 'utf8'), {
    window: { KaspenaPresentation: P, innerWidth: 1280, devicePixelRatio: 1 },
    URL: { createObjectURL: () => { const url = `blob:${made.length}`; made.push(url); return url; }, revokeObjectURL: (url: string) => revoked.push(url) },
  });
  return { api: P.stadium, made, revoked, meshes: () => meshes };
}

describe('bounded asynchronous relay backgrounds', () => {
  it('deduplicates a pending bake, returns a placeholder immediately, and reuses its URL', async () => {
    const { api, made } = stadium();
    let finish!: (value: unknown) => void;
    api.setWorkerBake(() => new Promise(resolve => { finish = resolve; }));
    const options = { parkId: 1, cam: 'lineup', w: 480, h: 299 };
    expect(api.parkImage(options)).toBeNull();
    const pending = api.requestPark(options);
    expect(api.requestPark(options)).toBe(pending);
    await Promise.resolve(); await Promise.resolve(); finish({ size: 4 });
    expect(await pending).toBe('blob:0');
    expect(api.parkImage(options)).toBe('blob:0');
    expect(made).toHaveLength(1);
    expect(api.bakeStats.baked).toBe(1);
    expect(api.cacheInfo().blobBytes).toBe(4);
  });

  it('revokes the oldest URL at 24 images and every remaining URL on page disposal', async () => {
    const { api, made, revoked } = stadium();
    api.setWorkerBake(async () => ({ size: 4 }));
    for (let parkId = 0; parkId < 25; parkId++) await api.requestPark({ parkId });
    expect(made).toHaveLength(25); expect(revoked).toEqual(['blob:0']);
    await api.requestPark({ parkId: 1 });
    await api.requestPark({ parkId: 25 });
    expect(revoked).toEqual(['blob:0', 'blob:2']);
    expect(api.cacheInfo().blobBytes).toBe(24 * 4);
    api.clearImages();
    expect(api.cacheInfo()).toEqual({ entries: 0, encodedChars: 0, blobBytes: 0 });
    expect(new Set(revoked).size).toBe(made.length);
  });

  it('does not publish a cancelled background or trigger a synchronous fallback after leaving the relay', async () => {
    const { api, made } = stadium();
    let finish!: (value: unknown) => void;
    api.setWorkerBake(() => new Promise(resolve => { finish = resolve; }));
    const job = api.requestPark({ parkId: 1 });
    await Promise.resolve(); await Promise.resolve(); api.cancelPending(); finish(null);
    expect(await job).toBeNull(); expect(made).toHaveLength(0);
    expect(api.bakeStats.pending).toBe(0);
  });

  it('reuses geometry for viewing cameras without overwriting their camera objects', () => {
    const { api, meshes } = stadium();
    const a = api.meshFor({ park: {}, parkId: 0, time: 'day', cam: 'lineup', crowd: 2 });
    const b = api.meshFor({ park: {}, parkId: 0, time: 'day', cam: 'centerfield', crowd: 2 });
    expect(meshes()).toBe(1); expect(a.cam.cam).toBe('lineup'); expect(b.cam.cam).toBe('centerfield');
    api.meshFor({ park: {}, parkId: 0, time: 'day', cam: 'lineup', crowd: 3 });
    expect(meshes()).toBe(2);
  });

  it('limits mobile resolution and disables expensive post processing at the automatic low tier', () => {
    const { api } = stadium();
    const quality = resolveQuality('auto', 390, 16);
    expect(quality).toBe('low'); expect(relaySize(320, quality, 3).w).toBe(480);
    expect(api.renderOptions(quality)).toEqual({ shadowSize: 1024, samples: 2, bloom: false, dof: false });
    expect(api.renderOptions('high')).toEqual({ shadowSize: 2048, samples: 4, bloom: true, dof: true });
  });
});
