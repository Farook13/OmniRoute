// Minimal DOM/Canvas stub so game modules can be imported in Node for
// syntax + top-level resolution checks (no rendering happens here).
const noop = () => {};

function makeCtx() {
  return new Proxy({}, {
    get(_, prop) {
      if (prop === 'canvas') return makeCanvas();
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop: noop });
      }
      if (prop === 'measureText') return () => ({ width: 0 });
      if (typeof prop === 'string') return noop;
      return noop;
    },
    set() { return true; },
  });
}

function makeCanvas() {
  const canvas = {
    width: 1,
    height: 1,
    getContext: () => makeCtx(),
    toDataURL: () => 'data:',
    addEventListener: noop,
    removeEventListener: noop,
    style: {},
  };
  return canvas;
}

globalThis.document = {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, addEventListener: noop }),
  createElementNS: () => ({ style: {} }),
  getElementById: () => null,
  addEventListener: noop,
  removeEventListener: noop,
  pointerLockElement: null,
  body: { appendChild: noop, style: {} },
};

globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.location = { href: 'http://localhost/', search: '' };
try { globalThis.navigator = { userAgent: 'node-stub', language: 'en' }; } catch { /* read-only in Node */ }
globalThis.performance = globalThis.performance || { now: () => Date.now() };
