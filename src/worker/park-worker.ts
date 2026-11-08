import './park-worker-environment';
import '../match/vendor/park_geometry.js';
import '../match/vendor/stage3d.js';
import '../match/vendor/gl3d.js';
import '../match/vendor/park_build.js';
import '../match/vendor/park_mesh.js';
import '../match/vendor/stadium.js';

type Spec = { w: number; h: number; quality: string; [key: string]: unknown };
type WorkerRenderer = {
  stadium: { meshFor: (spec: Spec) => unknown; renderOptions: (quality: string) => Record<string, unknown> };
  gl3d: { render: (scene: unknown, w: number, h: number, options: Record<string, unknown>) => OffscreenCanvas | null };
};
const scope = globalThis as unknown as { KaspenaPresentation: WorkerRenderer; onmessage: ((event: MessageEvent<{ id: number; spec: Spec }>) => void) | null; postMessage: (value: unknown) => void };
scope.onmessage = async ({ data }) => {
  const p = scope.KaspenaPresentation;
  let canvas: OffscreenCanvas | null = null;
  try {
    canvas = new OffscreenCanvas(data.spec.w, data.spec.h);
    const rendered = p.gl3d.render(p.stadium.meshFor(data.spec), data.spec.w, data.spec.h,
      { ...p.stadium.renderOptions(data.spec.quality), canvas });
    if (!rendered) throw new Error('Offscreen WebGL2 is unavailable');
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
    scope.postMessage({ id: data.id, blob });
  } catch (error) { scope.postMessage({ id: data.id, error: String(error) }); }
  finally {
    if (canvas) {
      try { (canvas.getContext('webgl2') as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* Already lost. */ }
      canvas.width = 0; canvas.height = 0;
    }
  }
};
