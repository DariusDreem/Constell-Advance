"use client";

import { MotionConfig } from "motion/react";

/**
 * Makes every `motion` animation of the site follow the visitor's "reduce
 * motion" setting. motion ignores that setting unless told otherwise
 * (`reducedMotion: "never"` by default); with "user", movements (position,
 * scale, rotation, layout changes such as reordering) become instant while
 * fades still play.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
