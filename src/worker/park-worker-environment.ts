/** The supplied renderer only needs canvas creation. No DOM, game state, engine or RNG runs here. */
const scope = globalThis as unknown as { window: unknown; document: { createElement: (tag: string) => OffscreenCanvas } };
scope.window = globalThis;
scope.document = { createElement(tag) {
  if (tag !== 'canvas') throw new Error('Only canvas creation is supported by the relay worker');
  return new OffscreenCanvas(1, 1);
} };
