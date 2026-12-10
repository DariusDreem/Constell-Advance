"use client";

import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { useAnimationsPaused } from "./useAnimationsPaused";

/**
 * Applies the visitor's choice of motion to the whole site.
 * - motion animations: motion ignores the "reduce motion" system setting
 *   unless told otherwise (`reducedMotion: "never"` by default). With "user",
 *   movements (position, scale, rotation, layout changes such as reordering)
 *   become instant while fades still play; with "always", the same happens
 *   whatever the system says, once the visitor paused the animations.
 * - CSS animations: `data-animations="paused"` on <html> stops them (see the
 *   matching block in app/globals.css).
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [paused] = useAnimationsPaused();

  useEffect(() => {
    const root = document.documentElement;
    if (paused) root.dataset.animations = "paused";
    else delete root.dataset.animations;
  }, [paused]);

  return <MotionConfig reducedMotion={paused ? "always" : "user"}>{children}</MotionConfig>;
}
