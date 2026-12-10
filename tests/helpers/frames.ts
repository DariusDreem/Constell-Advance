/** Waits for the browser to draw `count` animation frames (jsdom runs them about every 16 ms). */
export function animationFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const next = (left: number) => {
      if (left === 0) resolve();
      else requestAnimationFrame(() => next(left - 1));
    };
    next(count);
  });
}
