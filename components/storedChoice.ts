"use client";

import { useSyncExternalStore } from "react";

/**
 * A small choice of the visitor (one value among a few), remembered between
 * visits in localStorage and shared by every component that reads it, in this
 * tab and in the visitor's other tabs. When the browser refuses localStorage
 * (private mode, blocked storage), the choice lasts until the page is closed.
 * The server cannot know it: the first render uses `fallback`.
 */
export function storedChoice<T extends string>(
  key: string,
  values: readonly T[],
  fallback: T,
): () => [T, (value: T) => void] {
  const event = `${key}:change`;
  let memory = fallback;

  const isValue = (stored: string | null): stored is T => values.includes(stored as T);

  const read = (): T => {
    try {
      const stored = window.localStorage.getItem(key);
      return isValue(stored) ? stored : fallback;
    } catch {
      return memory;
    }
  };

  const subscribe = (notify: () => void) => {
    window.addEventListener(event, notify);
    window.addEventListener("storage", notify);
    return () => {
      window.removeEventListener(event, notify);
      window.removeEventListener("storage", notify);
    };
  };

  const write = (value: T) => {
    memory = value;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage refused: keep the in-memory value only.
    }
    window.dispatchEvent(new Event(event));
  };

  return function useStoredChoice() {
    return [useSyncExternalStore(subscribe, read, () => fallback), write];
  };
}
