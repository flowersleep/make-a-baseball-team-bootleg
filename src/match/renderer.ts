/* Only the supplied game's rendering subtree is loaded. No Kaspena engine, roster, arsenal or RNG. */
import './vendor/park_geometry.js';
import './vendor/stage3d.js';
import './vendor/gl3d.js';
import './vendor/park_build.js';
import './vendor/park_mesh.js';
import './vendor/stadium.js';
import './vendor/field_anim.js';
import './vendor/field_live.js';
import { bakeInWorker, stopBakeWorker } from './bake-worker';
import { createRendererCacheLifecycle } from './renderer-cache';

type Animation = { runs: unknown[]; fpos: string | null; batTo: number; [key: string]: unknown };
interface FieldRenderer {
  stadium: {
    requestPark: (options: Record<string, unknown>) => Promise<string | null>;
    clearImages: () => void;
    clearCache: () => void;
    cacheInfo: () => { entries: number; encodedChars: number; blobBytes: number };
    cancelPending: () => void;
    setWorkerBake: (bake: (options: Record<string, unknown>) => Promise<Blob>) => void;
  };
  gl3d: { clearTextureCache: () => void; textureCacheInfo: () => { entries: number; backingBytes: number } };
  stage3d: { clearTextureCache: () => void; textureCacheInfo: () => { entries: number; backingBytes: number } };
  fieldLive: {
    render: (options: Record<string, unknown>) => string;
    animate: (root: HTMLElement, plan: Animation, ms: number) => unknown;
    stop: () => void;
  };
  fieldAnim: {
    plan: (event: Record<string, unknown>, positions?: unknown, options?: Record<string, unknown>) => Animation | null;
    arcOf: (type: number, distance: number) => number;
    landOf: (direction: number, distance: number) => [number, number, number];
  };
}
export const renderer = () => (window as unknown as { KaspenaPresentation: FieldRenderer }).KaspenaPresentation;

renderer().stadium.setWorkerBake(bakeInWorker);
window.addEventListener("pagehide", () => { renderer().stadium.clearImages(); stopBakeWorker(); });
export const rendererCaches = createRendererCacheLifecycle(renderer, stopBakeWorker);
