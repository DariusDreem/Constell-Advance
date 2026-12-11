import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { API_BASE, buildOpenApiDocument } from "../../lib/api/openapi";

/*
 * The access matrix of docs/securite-api.md (section 6) must list every entry
 * point of the application, and nothing else: each route handler and method,
 * each page, each Server Action, with the scope it needs. This test reads the
 * table and the code, so a route added without its row, a row left after its
 * route is gone, or a scope that differs from the code, fails CI.
 */

const ROOT = path.join(__dirname, "..", "..");
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

interface Row {
  entry: string;
  cells: string[];
}

/** Every file called `name` under `dir`, relative to it. */
function filesNamed(dir: string, name: string): string[] {
  return readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === name)
    .map((file) => file.split(path.sep).join("/"));
}

/** URL of an App Router folder: `[id]` becomes `{id}`, a catch-all `{autre chemin}`. */
function urlOf(folder: string): string {
  const segments = folder
    .split("/")
    .filter((segment) => segment !== "." && segment !== "" && !segment.startsWith("("))
    .map((segment) =>
      segment.startsWith("[...") ? "{autre chemin}" : segment.replace(/^\[(\w+)\]$/, "{$1}"),
    );
  return `/${segments.join("/")}`;
}

/** HTTP methods a route file exports, by declaration or in an `export { … as GET }` list. */
function methodsOf(source: string): string[] {
  const methods = new Set<string>();
  for (const match of source.matchAll(/export (?:const|async function|function) (\w+)\b/g)) {
    if (HTTP_METHODS.includes(match[1])) methods.add(match[1]);
  }
  for (const list of source.matchAll(/export \{([^}]*)\}/g)) {
    for (const part of list[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop() ?? "";
      if (HTTP_METHODS.includes(name)) methods.add(name);
    }
  }
  return [...methods];
}

/** Server Actions of the site, by name, and whether each one goes through runAction (a write). */
function serverActions(): Map<string, boolean> {
  const actions = new Map<string, boolean>();
  for (const file of readdirSync(path.join(ROOT, "lib", "actions"))) {
    const source = readFileSync(path.join(ROOT, "lib", "actions", file), "utf8");
    if (!source.trimStart().startsWith('"use server"')) continue;
    for (const part of source.split(/^export async function /m).slice(1)) {
      const name = /^\w+/.exec(part)?.[0];
      if (name) actions.set(name, part.includes("runAction("));
    }
  }
  return actions;
}

/** Every entry point found in the code, written as in the matrix: "GET /api/v1/sky". */
function entryPointsInCode(): string[] {
  const routes = filesNamed("app", "route.ts").flatMap((file) => {
    const source = readFileSync(path.join(ROOT, "app", file), "utf8");
    return methodsOf(source).map((method) => `${method} ${urlOf(path.posix.dirname(file))}`);
  });
  const pages = filesNamed("app", "page.tsx").map((file) => `GET ${urlOf(path.posix.dirname(file))}`);
  const actions = [...serverActions().keys()].map((name) => `Action ${name}`);
  return [...routes, ...pages, ...actions].sort();
}

/** The rows of the matrix: one entry per method, with the cells of its row. */
function matrixRows(): Row[] {
  const doc = readFileSync(path.join(ROOT, "docs", "securite-api.md"), "utf8");
  const start = doc.indexOf("### Matrice des points d'entrée");
  const end = doc.indexOf("### Codes de refus");
  expect(start, "section « Matrice des points d'entrée »").toBeGreaterThan(-1);
  expect(end, "section « Codes de refus » après la matrice").toBeGreaterThan(start);

  const rows: Row[] = [];
  for (const line of doc.slice(start, end).split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    const point = /^`([^`]+)`/.exec(cells[1] ?? "")?.[1];
    if (!point) continue; // header and separator rows
    const methods = cells[0] === "Action" ? ["Action"] : [...cells[0].matchAll(/`([A-Z]+)`/g)].map((m) => m[1]);
    for (const method of methods) rows.push({ entry: `${method} ${point}`, cells });
  }
  return rows;
}

describe("matrice des points d'entrée (docs/securite-api.md)", () => {
  it("liste chaque route, page et Server Action du code, et rien d'autre", () => {
    // Arrange
    const inCode = entryPointsInCode();

    // Act
    const inMatrix = matrixRows()
      .map((row) => row.entry)
      .sort();

    // Assert
    expect(inMatrix).toEqual(inCode);
  });

  it("donne une seule ligne à chaque point d'entrée", () => {
    // Arrange
    const entries = matrixRows().map((row) => row.entry);

    // Act
    const repeated = entries.filter((entry, index) => entries.indexOf(entry) !== index);

    // Assert
    expect(repeated).toEqual([]);
  });

  it("donne pour chaque ligne l'accès, le scope, la règle de propriété et la réponse des trois rôles", () => {
    // Arrange
    const rows = matrixRows();

    // Act
    const incomplete = rows.filter((row) => row.cells.length !== 8 || row.cells.some((cell) => cell === ""));
    const unknownAccess = rows.filter((row) => !["Public", "Connecté", "Session"].includes(row.cells[2]));

    // Assert
    expect(rows.length).toBeGreaterThan(0);
    expect(incomplete.map((row) => row.entry)).toEqual([]);
    expect(unknownAccess.map((row) => row.entry)).toEqual([]);
  });

  it("couvre chaque opération du contrat OpenAPI, avec le même accès et le même scope", () => {
    // Arrange
    const doc = buildOpenApiDocument();
    const root = doc.security as unknown as Record<string, string[]>[];
    const rows = new Map(matrixRows().map((row) => [row.entry, row.cells]));
    const operations = Object.entries(doc.paths).flatMap(([apiPath, item]) =>
      Object.entries(item as Record<string, { security?: Record<string, string[]>[] }>)
        .filter(([method]) => HTTP_METHODS.includes(method.toUpperCase()))
        .map(([method, operation]) => {
          const security = operation.security ?? root;
          const scopes = [...new Set(security.flatMap((requirement) => Object.values(requirement).flat()))];
          return {
            entry: `${method.toUpperCase()} ${API_BASE}${apiPath}`,
            access: security.length === 0 ? "Public" : "Connecté",
            scope: scopes.length === 0 ? "—" : scopes.map((scope) => `\`${scope}\``).join(", "),
          };
        }),
    );

    // Act
    const mismatched = operations.filter(({ entry, access, scope }) => {
      const cells = rows.get(entry);
      return cells?.[2] !== access || cells?.[3] !== scope;
    });

    // Assert
    expect(operations.length).toBeGreaterThan(0);
    expect(mismatched.map((operation) => operation.entry)).toEqual([]);
  });

  it("exige sky:write pour chaque Server Action qui écrit, et aucun scope pour les autres", () => {
    // Arrange
    const rows = new Map(matrixRows().map((row) => [row.entry, row.cells]));

    // Act
    const mismatched = [...serverActions()].filter(([name, writes]) => {
      const scope = rows.get(`Action ${name}`)?.[3];
      return scope !== (writes ? "`sky:write`" : "—");
    });

    // Assert
    expect(serverActions().size).toBeGreaterThan(0);
    expect(mismatched.map(([name]) => name)).toEqual([]);
  });
});
