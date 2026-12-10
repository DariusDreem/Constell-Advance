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
