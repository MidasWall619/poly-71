// Just enough of a browser for app modules that touch the page when they load, so their pure parts can be tested
// in Node. Import this first.
const g = globalThis as any;
const noop = () => {};
const el = () => ({
  style: { setProperty: noop },
  classList: { add: noop, remove: noop, toggle: noop },
  addEventListener: noop,
  append: noop,
  setAttribute: noop,
  querySelector: () => null,
  querySelectorAll: () => [],
  dataset: {},
});
g.window ??= g;
g.matchMedia ??= () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
g.devicePixelRatio ??= 1;
g.localStorage ??= { getItem: () => null, setItem: noop, removeItem: noop };
g.navigator ??= { userAgent: 'node', hardwareConcurrency: 8, maxTouchPoints: 0 };
g.document ??= {
  documentElement: { ...el(), dataset: {} },
  body: el(),
  createElement: el,
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: noop,
  baseURI: 'http://localhost/',
};
g.addEventListener ??= noop;
g.MutationObserver ??= class {
  observe() {}
};
g.ResizeObserver ??= class {
  observe() {}
};
g.getComputedStyle ??= () => ({ getPropertyValue: () => '', colorScheme: 'light' });
