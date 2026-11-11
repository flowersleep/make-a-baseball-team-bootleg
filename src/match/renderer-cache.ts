/** Presentation caches belong to the current league/view, never to simulation state. */
export interface PresentationCaches {
  fieldLive: { stop(): void };
  stadium: { clearCache(): void };
  gl3d: { clearTextureCache(): void };
  stage3d: { clearTextureCache(): void };
}

export function createRendererCacheLifecycle(getRenderer: () => PresentationCaches, stopBackground?: () => void) {
  let owner: string | null = null;
  let generation = 0, users = 0;
  const clear = () => {
    const renderer = getRenderer();
    renderer.fieldLive.stop();
    renderer.stadium.clearCache();
    renderer.gl3d.clearTextureCache();
    renderer.stage3d.clearTextureCache();
    stopBackground?.();
  };
  return {
    acquire(identity: string) {
      if (owner !== identity) {
        clear();
        owner = identity;
        generation++;
        users = 0;
      }
      const acquired = generation;
      users++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        // A late cleanup from a previous league cannot discard the current league's cache.
        if (acquired !== generation) return;
        if (--users === 0) { clear(); owner = null; }
      };
    },
  };
}
