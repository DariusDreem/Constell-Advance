/*
 * Browser APIs that jsdom does not provide, replaced by small fakes the tests
 * can drive. Installed for every component test by tests/setup/dom.ts.
 */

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
