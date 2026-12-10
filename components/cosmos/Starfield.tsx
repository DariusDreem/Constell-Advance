"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/components/motion/usePrefersReducedMotion";

const TAU = Math.PI * 2;
const STAR_COUNT = 420;
const TINTS = ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#cdbcff", "#bfe3ff", "#ffe7c2"];

/** Small seeded generator: the background sky is the same on every visit. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Average brightness of a twinkling star (0.62 + 0.38 × sin), used when nothing moves. */
const STILL_TWINKLE = 0.62;

/**
 * Twinkling background stars, drawn on a full-screen canvas. When the visitor
 * asks for less motion, the same sky is drawn once, still, at its average
 * brightness, and redrawn only when the window is resized.
 */
export function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const random = seeded(20261114);
    const stars = Array.from({ length: STAR_COUNT }, () => ({
      x: random(),
      y: random(),
      radius: 0.35 + random() ** 4 * 1.5,
      base: 0.2 + random() * 0.6,
      speed: 0.25 + random() * 1.3,
      phase: random() * TAU,
      tint: TINTS[Math.floor(random() * TINTS.length)],
    }));

    let width = 0;
    let height = 0;
    let frame = 0;

    const paint = (time: number) => {
      const seconds = time / 1000;
      context.clearRect(0, 0, width, height);
      for (const star of stars) {
        const twinkle = reducedMotion
          ? STILL_TWINKLE
          : 0.62 + 0.38 * Math.sin(seconds * star.speed + star.phase);
        context.globalAlpha = star.base * twinkle;
        context.fillStyle = star.tint;
        context.beginPath();
        context.arc(star.x * width, star.y * height, star.radius, 0, TAU);
        context.fill();
      }
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      // Resizing clears the canvas: a still sky must be drawn again at once.
      if (reducedMotion) paint(0);
    };

    const animate = (time: number) => {
      paint(time);
      frame = requestAnimationFrame(animate);
    };

    resize();
    window.addEventListener("resize", resize);
    if (!reducedMotion) frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [reducedMotion]);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" />;
}
