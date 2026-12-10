"use client";

import { storedChoice } from "@/components/storedChoice";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

const useAnimationChoice = storedChoice("constellation:animations", ["running", "paused"], "running");

/**
 * True when the visitor paused the animations with the button of the page
 * (WCAG 2.2.2, RGAA 13.8). Remembered between visits.
 */
export function useAnimationsPaused(): [boolean, (paused: boolean) => void] {
  const [choice, setChoice] = useAnimationChoice();
  return [choice === "paused", (paused) => setChoice(paused ? "paused" : "running")];
}

/**
 * True when nothing should move on its own: the visitor asked their system
 * for less motion, or paused the animations on the site.
 */
export function useAnimationsStopped(): boolean {
  const reduced = usePrefersReducedMotion();
  const [paused] = useAnimationsPaused();
  return reduced || paused;
}
