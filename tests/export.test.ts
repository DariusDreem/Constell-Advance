import { describe, expect, it } from "vitest";
import type { SkyView } from "../lib/api/sky";
import { exportContent, exportFileName, missingFromExport } from "../lib/export";
import { ALICE } from "./helpers/sky-fixtures";

/* lib/export.ts: the file saved by « Exporter mes données ». */

const sky = (features: SkyView["features"]): SkyView => ({
  user: ALICE,
  features,
  mainPosition: null,
  hubs: [],
  domains: [],
  stars: [],
});

describe("export des données", () => {
  it("nomme le fichier avec le jour de l'export", () => {
    expect(exportFileName(new Date("2026-12-26T10:00:00Z"))).toBe("constellation-2026-12-26.json");
  });

  it("garde tout ce que l'API renvoie, dans un JSON lisible", () => {
    // Arrange
    const data = sky({ hubs: true, positions: true });

    // Act
    const content = exportContent(data);

    // Assert
    expect(JSON.parse(content)).toEqual(data);
    expect(content).toContain('\n  "user": {');
  });

  it.each([
    [{ hubs: true, positions: true }, null],
    [{ hubs: false, positions: false }, "tes centres n'ont pas pu être lus"],
    [{ hubs: true, positions: false }, "la place de tes centres n'a pas pu être lue"],
  ])("avec %o, signale ce qui manque : %s", (features, missing) => {
    expect(missingFromExport(sky(features))).toBe(missing);
  });
});
