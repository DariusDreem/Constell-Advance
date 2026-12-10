"use client";

import { PauseIcon, PlayIcon } from "@/components/icons";
import { useAnimationsPaused } from "./useAnimationsPaused";

/**
 * Pauses or restarts every animation of the site: twinkling sky, halos,
 * threads, zooms (WCAG 2.2.2, RGAA 13.8). A toggle button: its name stays the
 * same and `aria-pressed` tells whether the animations are paused.
 */
export function AnimationToggle({ className = "" }: { className?: string }) {
  const [paused, setPaused] = useAnimationsPaused();
  return (
    <button
      type="button"
      aria-pressed={paused}
      aria-label="Mettre les animations en pause"
      title={paused ? "Relancer les animations" : "Mettre les animations en pause"}
      onClick={() => setPaused(!paused)}
      className={`glass grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white ${className}`}
    >
      {paused ? <PlayIcon /> : <PauseIcon />}
    </button>
  );
}
