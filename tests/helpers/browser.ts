/*
 * Browser APIs that jsdom does not provide, replaced by small fakes the tests
 * can drive. Installed for every component test by tests/setup/dom.ts.
 */

/** Size given to each element by the fake ResizeObserver: jsdom does no layout. */
const layoutSize = new WeakMap<Element, { width: number; height: number }>();

/** ResizeObserver: the sky measures its space with it. Tests decide the size. */
export class FakeResizeObserver {
  static readonly instances = new Set<FakeResizeObserver>();
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.add(this);
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
    FakeResizeObserver.instances.delete(this);
  }

  /** Reports a new size for every observed element. */
  resize(width: number, height: number): void {
    for (const target of this.targets) layoutSize.set(target, { width, height });
    const entries = [...this.targets].map(
      (target) => ({ target, contentRect: { width, height } }) as unknown as ResizeObserverEntry,
    );
    if (entries.length > 0) this.callback(entries, this as unknown as ResizeObserver);
  }
}

/** Gives every observed element (the sky) a size, as the browser does after layout. */
export function resizeObserved(width: number, height: number): void {
  for (const observer of FakeResizeObserver.instances) observer.resize(width, height);
}

/**
 * The visitor's "reduce motion" system setting, as the page reads it with
 * matchMedia. Matches both "(prefers-reduced-motion: reduce)" (the site) and
 * "(prefers-reduced-motion)" (the motion library).
 */
const REDUCED_MOTION = /^\(prefers-reduced-motion(: ?reduce)?\)$/;
let reducedMotion = false;
const changeListeners = new Set<{ list: MediaQueryList; listener: EventListener }>();

/** matchMedia: every query answers "no", except reduced motion when the test turns it on. */
export function installMatchMedia(): void {
  window.matchMedia = (query: string) => {
    const list = {
      media: query,
      get matches() {
        return reducedMotion && REDUCED_MOTION.test(query);
      },
      onchange: null,
      addEventListener: (type: string, listener: EventListener) => {
        if (type === "change") changeListeners.add({ list, listener });
      },
      removeEventListener: (type: string, listener: EventListener) => {
        for (const entry of changeListeners) {
          if (entry.list === list && entry.listener === listener) changeListeners.delete(entry);
        }
      },
      addListener: (listener: EventListener) => list.addEventListener("change", listener),
      removeListener: (listener: EventListener) => list.removeEventListener("change", listener),
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
    return list;
  };
}

/** The visitor turns "reduce motion" on or off; open pages are told, as in a browser. */
export function setReducedMotion(on: boolean): void {
  if (reducedMotion === on) return;
  reducedMotion = on;
  for (const { list, listener } of [...changeListeners]) {
    if (REDUCED_MOTION.test(list.media)) listener(new Event("change"));
  }
}

/** Pages still listening to the "reduce motion" setting. */
export const reducedMotionListeners = (): number =>
  [...changeListeners].filter(({ list }) => REDUCED_MOTION.test(list.media)).length;

/**
 * The width and height of an <svg> (SVGAnimatedLength), which d3-zoom reads to
 * know the visible area. jsdom lacks them: they return the size last given by
 * the fake ResizeObserver, 0 before that.
 */
export function installSvgSize(): void {
  for (const dimension of ["width", "height"] as const) {
    Object.defineProperty(SVGSVGElement.prototype, dimension, {
      configurable: true,
      get(this: SVGSVGElement) {
        return { baseVal: { value: layoutSize.get(this)?.[dimension] ?? 0 } };
      },
    });
  }
}

/**
 * Pointer capture (used to drag a centre of the sky): jsdom before 31.1 lacks
 * it, it has no effect here. jsdom 31.1 and later keep their own, which models
 * one mouse (pointer id 1) whose buttons are never pressed: capture is never
 * set, and any other pointer id throws NotFoundError.
 */
export function installPointerCapture(): void {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
}
