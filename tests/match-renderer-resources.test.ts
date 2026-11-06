import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

interface CanvasDouble {
  width: number;
  height: number;
  getContext(kind: string, options?: unknown): unknown;
  toDataURL(type: string, quality: number): string;
}
interface GlVendor {
  supported(): boolean;
  releaseCanvas(canvas: CanvasDouble): void;
  render(scene: unknown, width: number, height: number, options?: { canvas?: CanvasDouble }): CanvasDouble | null;
}
interface StadiumVendor {
  parkImage(options: Record<string, unknown>): string | null;
  clearCache(): void;
  cacheInfo(): { entries: number; encodedChars: number };
}

/** Execute the actual vendor source, not a copied disposal implementation.
 * Canvas/driver doubles exercise ownership and errors; these are not GPU pixel or memory benchmarks. */
function loadVendor(canvases: CanvasDouble[]) {
  const namespace = {} as { gl3d: GlVendor; stadium: StadiumVendor; [key: string]: unknown };
  const createElement = vi.fn((tag: string) => {
    if (tag !== 'canvas') throw new Error(`Unexpected element: ${tag}`);
    const next = canvases.shift();
    if (!next) throw new Error('Unexpected canvas allocation');
    return next;
  });
  const context = { window: { KaspenaPresentation: namespace, innerWidth: 1280, devicePixelRatio: 1 },
    document: { createElement } };
  const load = (name: string) => runInNewContext(
    readFileSync(new URL(`../src/match/vendor/${name}.js`, import.meta.url), 'utf8'), context, { filename: `${name}.js` });
  load('gl3d');
  return { namespace, createElement, load };
}
function canvas(getContext: CanvasDouble['getContext']): CanvasDouble {
  return { width: 1200, height: 747, getContext,
    toDataURL: () => { throw new Error('Unexpected serialization'); } };
}
function installParkStubs(namespace: ReturnType<typeof loadVendor>['namespace'], fallback: () => CanvasDouble) {
  namespace.parkBuild = { shapeOf: () => ({}), camParams: () => ({}), camera: () => ({}),
    build: () => ({ faces: [], sky: [] }) };
  namespace.parkMesh = { build: () => ({}) };
  namespace.stage3d = { render: fallback };
}
const parkOptions = { parkId: 7, park: { capacity: 35000 }, timeOfDay: 'day', cam: 'lineup', w: 1200, h: 747 };

describe('vendor canvas and WebGL ownership', () => {
  it('releases the successful support probe before returning true', () => {
    const loseContext = vi.fn(), probe = canvas(() => ({ getExtension: () => ({ loseContext }) }));
    const { namespace, createElement } = loadVendor([probe]);
    expect(namespace.gl3d.supported()).toBe(true);
    expect(createElement).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect([probe.width, probe.height]).toEqual([0, 0]);
  });

  it.each(['unsupported', 'context-error'] as const)('resets a %s probe and reports false', (mode) => {
    const probe = canvas(() => { if (mode === 'context-error') throw new Error('Context denied'); return null; });
    const { namespace } = loadVendor([probe]);
    expect(namespace.gl3d.supported()).toBe(false);
    expect([probe.width, probe.height]).toEqual([0, 0]);
  });

  it('reports false when the support-probe canvas cannot be allocated', () => {
    const { namespace, createElement } = loadVendor([]);
    createElement.mockImplementationOnce(() => { throw new Error('Canvas allocation denied'); });
    expect(namespace.gl3d.supported()).toBe(false);
    expect(createElement).toHaveBeenCalledTimes(1);
  });

  it('resets the backing canvas when WEBGL_lose_context is unavailable', () => {
    const getExtension = vi.fn(() => null), baked = canvas(() => ({ getExtension }));
    const { namespace } = loadVendor([]);
    expect(() => namespace.gl3d.releaseCanvas(baked)).not.toThrow();
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect([baked.width, baked.height]).toEqual([0, 0]);
    // This only proves the explicit backing-store fallback, not immediate driver allocation reclamation.
  });

  it.each(['context', 'extension', 'lose'] as const)('does not expose a %s disposal exception', (mode) => {
    const baked = canvas(() => {
      if (mode === 'context') throw new Error('Dispose getContext');
      return { getExtension: () => {
        if (mode === 'extension') throw new Error('Dispose getExtension');
        return { loseContext: () => { throw new Error('Dispose loseContext'); } };
      } };
    });
    const { namespace } = loadVendor([]);
    expect(() => namespace.gl3d.releaseCanvas(baked)).not.toThrow();
    expect([baked.width, baked.height]).toEqual([0, 0]);
  });

  it('releases an internally created canvas when the real shader compile path fails', () => {
    const loseContext = vi.fn();
    const driver = {
      getExtension: (name: string) => name === 'WEBGL_lose_context' ? { loseContext } : null,
      getParameter: () => 4, createProgram: () => ({}), createShader: () => ({}),
      shaderSource() {}, compileShader() {}, attachShader() {}, getShaderParameter: () => false,
      getShaderInfoLog: () => 'fixture shader compilation failed',
    };
    const baked = canvas(() => driver), { namespace, createElement } = loadVendor([baked]);
    expect(() => namespace.gl3d.render({}, 1200, 747, {})).toThrow('shader: fixture shader compilation failed');
    expect(createElement).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect([baked.width, baked.height]).toEqual([0, 0]);
  });

  it('preserves the exact render failure when disposal also fails', () => {
    const original = new Error('Original driver failure'), loseContext = vi.fn(() => { throw new Error('Cleanup failure'); });
    const baked = canvas(() => ({
      getExtension: (name: string) => name === 'WEBGL_lose_context' ? { loseContext } : null,
      getParameter: () => 4, createProgram: () => { throw original; },
    }));
    const { namespace } = loadVendor([]);
    let caught: unknown;
    try { namespace.gl3d.render({}, 1200, 747, { canvas: baked }); } catch (error) { caught = error; }
    expect(caught).toBe(original);
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect([baked.width, baked.height]).toEqual([0, 0]);
  });
});

describe('actual stadium JPEG ownership and cache', () => {
  it('encodes before disposing and keeps the exact cached JPEG usable after disposal', () => {
    const events: string[] = [], jpeg = 'data:image/jpeg;base64,c3RhYmxlLWJha2U=';
    const probe = canvas(() => ({ getExtension: () => ({ loseContext: () => events.push('probe disposed') }) }));
    const baked = canvas(() => ({ getExtension: () => ({ loseContext: () => events.push('bake disposed') }) }));
    const serialize = vi.fn((type: string, quality: number) => {
      expect([baked.width, baked.height, type, quality]).toEqual([1200, 747, 'image/jpeg', 0.88]);
      events.push('JPEG copied'); return jpeg;
    });
    baked.toDataURL = serialize;
    const { namespace, load, createElement } = loadVendor([probe]);
    installParkStubs(namespace, () => { throw new Error('Unexpected fallback'); });
    const render = vi.fn(() => baked); namespace.gl3d.render = render;
    load('stadium');
    expect(namespace.stadium.parkImage(parkOptions)).toBe(jpeg);
    expect(events).toEqual(['probe disposed', 'JPEG copied', 'bake disposed']);
    expect([baked.width, baked.height]).toEqual([0, 0]);
    expect(namespace.stadium.parkImage(parkOptions)).toBe(jpeg);
    expect(render).toHaveBeenCalledTimes(1); expect(serialize).toHaveBeenCalledTimes(1);
    expect(createElement).toHaveBeenCalledTimes(1);
    expect(namespace.stadium.cacheInfo()).toEqual({ entries: 1, encodedChars: jpeg.length });
    namespace.stadium.clearCache();
    expect(namespace.stadium.cacheInfo()).toEqual({ entries: 0, encodedChars: 0 });
  });

  it.each([false, true])('retains JPEG success/failure when disposal throws (JPEG failure: %s)', (failJpeg) => {
    const original = new Error('Original JPEG failure'), loseContext = vi.fn(() => { throw new Error('Dispose failure'); });
    const probe = canvas(() => ({ getExtension: () => ({ loseContext() {} }) }));
    const baked = canvas(() => ({ getExtension: () => ({ loseContext }) }));
    baked.toDataURL = () => { if (failJpeg) throw original; return 'copied-jpeg'; };
    const { namespace, load } = loadVendor([probe]);
    installParkStubs(namespace, () => { throw new Error('Unexpected fallback'); });
    namespace.gl3d.render = () => baked;
    load('stadium');
    let caught: unknown, result: string | null | undefined;
    try { result = namespace.stadium.parkImage(parkOptions); } catch (error) { caught = error; }
    expect(caught).toBe(failJpeg ? original : undefined);
    expect(result).toBe(failJpeg ? undefined : 'copied-jpeg');
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect([baked.width, baked.height]).toEqual([0, 0]);
    expect(namespace.stadium.cacheInfo().entries).toBe(failJpeg ? 0 : 1);
  });

  it('also releases the 2D fallback canvas after an unsupported WebGL probe', () => {
    const probe = canvas(() => null), baked = canvas(() => null);
    baked.toDataURL = () => 'fallback-jpeg';
    const { namespace, load } = loadVendor([probe]);
    const fallback = vi.fn(() => baked); installParkStubs(namespace, fallback);
    const render = vi.fn(() => { throw new Error('Unsupported WebGL must not render'); }); namespace.gl3d.render = render;
    load('stadium');
    expect(namespace.stadium.parkImage(parkOptions)).toBe('fallback-jpeg');
    expect(fallback).toHaveBeenCalledTimes(1); expect(render).not.toHaveBeenCalled();
    expect([probe.width, probe.height, baked.width, baked.height]).toEqual([0, 0, 0, 0]);
  });
});
