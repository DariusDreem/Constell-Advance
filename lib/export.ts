import type { SkyView } from "@/lib/api/sky";

/** Name of the exported file, with the day of the export: constellation-2026-12-26.json. */
export function exportFileName(date: Date): string {
  return `constellation-${date.toISOString().slice(0, 10)}.json`;
}

/** Content of the exported file: the answer of GET /api/v1/sky, indented to be readable. */
export function exportContent(sky: SkyView): string {
  return `${JSON.stringify(sky, null, 2)}\n`;
}

/**
 * What the file lacks, or null when it is complete. The sky still loads when
 * its centres cannot be read (lib/data.ts), so the site keeps working; an
 * export must not pass for complete then.
 */
export function missingFromExport({ features }: SkyView): string | null {
  if (!features.hubs) return "tes centres n'ont pas pu être lus";
  if (!features.positions) return "la place de tes centres n'a pas pu être lue";
  return null;
}
