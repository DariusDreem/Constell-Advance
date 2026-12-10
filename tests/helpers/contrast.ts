/*
 * Contrast ratio as defined by WCAG 2.2 (relative luminance of sRGB colours),
 * and the backgrounds of the application rebuilt from app/globals.css, to check
 * colours against them in tests/contrast.test.ts.
 */

export type Rgb = readonly [number, number, number];

/** "#7dd3fc" → [125, 211, 252]. */
export function hex(colour: string): Rgb {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(colour.slice(start, start + 2), 16));
  return [r, g, b];
}

/** A colour at `alpha` opacity painted over an opaque background. */
export function over(colour: Rgb, alpha: number, background: Rgb): Rgb {
  const [r, g, b] = colour.map((channel, index) => channel * alpha + background[index] * (1 - alpha));
  return [r, g, b];
}

function luminance(colour: Rgb): number {
  const [r, g, b] = colour.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** From 1 (same colour) to 21 (black on white). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

export const WHITE: Rgb = [255, 255, 255];

/**
 * The lightest point of the sky (.cosmos in globals.css): the violet nebula at
 * its peak, over the central halo, over the middle of the vertical gradient.
 * Text that reads there reads everywhere on the sky.
 */
export const SKY = over([109, 40, 217], 0.26, over([30, 16, 64], 0.55, hex("#0a0518")));

/** A glass panel (.glass in globals.css) over that point of the sky. */
export const PANEL = over([4, 2, 12], 0.48, SKY);

/** A text field (.field) inside a panel. */
export const FIELD = over(WHITE, 0.05, PANEL);
