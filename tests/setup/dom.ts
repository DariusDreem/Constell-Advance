import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import {
  FakeResizeObserver,
  installMatchMedia,
  installPointerCapture,
  installSvgSize,
  setReducedMotion,
} from "../helpers/browser";

/*
 * Runs before every component test (*.test.tsx, jsdom environment):
 * DOM matchers (toBeInTheDocument, toHaveAccessibleName…), a fresh page for
 * each test, and the browser APIs jsdom lacks.
 */

globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
installSvgSize();
installPointerCapture();

beforeEach(() => {
  installMatchMedia();
  // Every test starts without the "reduce motion" setting; listeners left by
  // libraries (motion keeps one per test file) are told as well.
  setReducedMotion(false);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  FakeResizeObserver.instances.clear();
});
