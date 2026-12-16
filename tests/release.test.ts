import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "../lib/api/openapi";

/*
 * A published version shows in several places: the changelog, package.json
 * and the API contract (docs/mise-a-jour.md, section 6). This test reads them
 * all, so a release that forgets one of them fails CI instead of shipping two
 * different version numbers.
 */

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const CHANGELOG = read("CHANGELOG.md");
const REPOSITORY = "https://github.com/DariusDreem/constell-advance";

/** The released versions of the changelog, newest first, with their date. */
const RELEASES = [...CHANGELOG.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$/gm)].map(
  ([, version, date]) => ({ version, date }),
);
const LATEST = RELEASES[0]?.version;

/** Compares two x.y.z versions: negative when `a` comes before `b`. */
function compareVersions(a: string, b: string): number {
  const [x, y] = [a, b].map((version) => version.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

describe("Version publiée", () => {
  it("le CHANGELOG garde une section « Non publié » au-dessus des versions", () => {
    expect(RELEASES.length).toBeGreaterThan(0);
    expect(CHANGELOG.indexOf("## [Non publié]")).toBeGreaterThan(-1);
    expect(CHANGELOG.indexOf("## [Non publié]")).toBeLessThan(CHANGELOG.indexOf(`## [${LATEST}]`));
  });

  it("les versions du CHANGELOG vont de la plus récente à la plus ancienne", () => {
    for (let index = 1; index < RELEASES.length; index++) {
      const [newer, older] = [RELEASES[index - 1], RELEASES[index]];
      expect(compareVersions(newer.version, older.version)).toBeGreaterThan(0);
      expect(newer.date >= older.date).toBe(true);
    }
  });

  it("package.json et package-lock.json portent la dernière version du CHANGELOG", () => {
    const lock = JSON.parse(read("package-lock.json"));
    expect(JSON.parse(read("package.json")).version).toBe(LATEST);
    expect(lock.version).toBe(LATEST);
    expect(lock.packages[""].version).toBe(LATEST);
  });

  it("le contrat de l'API porte la même version, dans le code et dans docs/openapi.json", () => {
    expect(buildOpenApiDocument().info.version).toBe(LATEST);
    expect(JSON.parse(read("docs/openapi.json")).info.version).toBe(LATEST);
  });

  it("chaque version a son lien, et « Non publié » compare depuis la dernière", () => {
    expect(CHANGELOG).toContain(`[Non publié]: ${REPOSITORY}/compare/v${LATEST}...HEAD`);
    RELEASES.forEach(({ version }, index) => {
      const previous = RELEASES[index + 1]?.version;
      const link = previous
        ? `[${version}]: ${REPOSITORY}/compare/v${previous}...v${version}`
        : `[${version}]: ${REPOSITORY}/releases/tag/v${version}`;
      expect(CHANGELOG).toContain(link);
    });
  });
});
