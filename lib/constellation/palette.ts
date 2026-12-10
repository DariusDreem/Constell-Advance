import type { StarStatus } from "./types";

/*
 * Colours and opacities of the sky. Their contrast against the sky's lightest
 * point is checked by tests/contrast.test.ts: 4.5:1 for text (WCAG 1.4.3,
 * RGAA 3.2), 3:1 for the shapes that carry information (WCAG 1.4.11, RGAA 3.3).
 */

/** Colours offered for domains: soft, luminous tints that read well on a dark sky. */
export const DOMAIN_COLORS = [
  "#c4a5ff",
  "#7dd3fc",
  "#fcd34d",
  "#fb7185",
  "#6ee7b7",
  "#fdba74",
  "#f0abfc",
  "#93c5fd",
] as const;

/** Names of the palette's colours, read by screen readers instead of their hex code. */
export const DOMAIN_COLOR_NAMES: Record<string, string> = {
  "#c4a5ff": "lavande",
  "#7dd3fc": "bleu ciel",
  "#fcd34d": "ambre",
  "#fb7185": "rose",
  "#6ee7b7": "menthe",
  "#fdba74": "pêche",
  "#f0abfc": "orchidée",
  "#93c5fd": "bleuet",
};

/** Colour of a locked star's shape: a grey, fully opaque to keep 3:1 on the sky. */
export const LOCKED_STAR_COLOR = "#716d8a";

/** Opacity of a star's shape (white, or grey when locked), by status. */
export const STAR_FILL_OPACITY: Record<StarStatus, number> = { achieved: 1, available: 0.72, locked: 1 };

/** Opacity of a star's name (white), by status: fainter when locked, still 4.5:1. */
export const STAR_LABEL_OPACITY: Record<StarStatus, number> = { achieved: 0.95, available: 0.72, locked: 0.6 };

/**
 * Opacity of a sector's name, in its domain's colour: full, which the rose of
 * the palette needs to reach 4.5:1. Dimmed while another domain is put forward,
 * a passing state whose names the list view gives at full contrast.
 */
export const SECTOR_LABEL_OPACITY = { rest: 1, dimmed: 0.45 } as const;
