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

/** matchMedia: answers "no" to every query unless told otherwise (e.g. reduced motion). */
export function installMatchMedia(matching: (query: string) => boolean = () => false): void {
  window.matchMedia = (query: string) =>
    ({
      matches: matching(query),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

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

/** Pointer capture (used to drag a centre of the sky): jsdom lacks it, it has no effect here. */
export function installPointerCapture(): void {
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
}
