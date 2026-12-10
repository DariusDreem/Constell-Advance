"use client";

import { useSyncExternalStore } from "react";

/** Media query matched when the visitor asked their system to limit animations. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function mediaQuery(): MediaQueryList | null {
  return typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION_QUERY) : null;
}

function subscribe(notify: () => void): () => void {
  const query = mediaQuery();
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
}

const read = (): boolean => mediaQuery()?.matches ?? false;

/**
 * True when the visitor asked their system to reduce motion (WCAG 2.3.3). Follows
 * the setting live if it changes during the visit. The server cannot know it,
 * so the first render assumes no preference; the browser corrects it at once.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
