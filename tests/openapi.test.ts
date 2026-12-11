import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { API_BASE, buildOpenApiDocument } from "../lib/api/openapi";
import { DomainCreate, HubCreate, StarCreate } from "../lib/api/schemas";

type Node = Record<string, unknown>;

const doc = buildOpenApiDocument();
const METHODS = ["get", "post", "put", "patch", "delete"];

function refsIn(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) for (const item of node) refsIn(item, found);
  else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") found.push(value);
      else refsIn(value, found);
    }
  }
  return found;
}

function resolve(ref: string): unknown {
  return ref
    .replace(/^#\//, "")
    .split("/")
    .reduce<unknown>((node, key) => (node as Node | undefined)?.[key], doc);
}

/** Path and methods of every route file under app/api/v1, as the router serves them. */
function routesOnDisk(): Map<string, string[]> {
  const root = path.join(__dirname, "..", "app", "api", "v1");
  const routes = new Map<string, string[]>();
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) => path.basename(file) === "route.ts" && !file.includes("[..."),
  );
  for (const file of files) {
    const dir = path.dirname(file).split(path.sep).join("/");
    const apiPath = `/${dir}`.replace(/\[(\w+)\]/g, "{$1}");
    const source = readFileSync(path.join(root, file), "utf8");
    const methods = [...source.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/g)]
      .map((match) => match[1].toLowerCase())
      .sort();
    routes.set(apiPath, methods);
  }
  return routes;
}

describe("OpenAPI document", () => {
  it("matches the contract committed in docs/openapi.json", async () => {
    // The contract is versioned next to the code: a pull request shows every
    // change to it, and Redocly lints this file in CI (`npm run lint:openapi`).
    // After a change to the API, rewrite it with `npm run openapi:update`.
    await expect(`${JSON.stringify(doc, null, 2)}\n`).toMatchFileSnapshot("../docs/openapi.json");
  });

  it("is an OpenAPI 3.1 document served under the API base", () => {
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers[0].url).toBe(API_BASE);
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it("documents exactly the routes that exist", () => {
    const documented = new Map(
      Object.entries(doc.paths).map(([apiPath, item]) => [
        apiPath,
        Object.keys(item as Node)
          .filter((key) => METHODS.includes(key))
          .sort(),
      ]),
    );
    expect(documented).toEqual(routesOnDisk());
  });

  it("only refers to components that exist", () => {
    const refs = refsIn(doc);
    expect(refs.length).toBeGreaterThan(50);
    for (const ref of refs) expect(resolve(ref), ref).toBeDefined();
  });

  it("gives every operation a unique id, a summary and responses", () => {
    const ids: string[] = [];
    for (const item of Object.values(doc.paths)) {
      for (const [method, op] of Object.entries(item as Node)) {
        if (!METHODS.includes(method)) continue;
        const operation = op as Node;
        ids.push(operation.operationId as string);
        expect(operation.summary).toBeTruthy();
        expect(Object.keys(operation.responses as Node).length).toBeGreaterThan(0);
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("declares the {id} parameter wherever a path has one", () => {
    for (const [apiPath, item] of Object.entries(doc.paths)) {
      if (!apiPath.includes("{id}")) continue;
      for (const [method, op] of Object.entries(item as Node)) {
        if (!METHODS.includes(method)) continue;
        expect((op as Node).parameters, `${method} ${apiPath}`).toContainEqual({
          $ref: "#/components/parameters/Id",
        });
      }
    }
  });

  it("builds the request bodies from the server's validation rules", () => {
    const schemas = doc.components.schemas as Record<string, Node>;
    const create = schemas.StarCreate;
    const update = schemas.StarUpdate;
    expect(create.required).toEqual(
      expect.arrayContaining(["domainId", "title", "tier", "achievedAt", "prerequisiteIds"]),
    );
    expect(create.required).not.toContain("id");
    expect(Object.keys(update.properties as Node)).not.toContain("id");
    expect(Object.keys(update.properties as Node)).not.toContain("createdAt");
    const title = (create.properties as Record<string, Node>).title;
    expect(title).toMatchObject({ type: "string", minLength: 1, maxLength: 80 });
    expect(schemas.Star.required).toContain("status");
  });

  it("gives examples that the server would accept", () => {
    const schemas = doc.components.schemas as Record<string, Node>;
    const checks = [
      [DomainCreate, schemas.DomainCreate],
      [HubCreate, schemas.HubCreate],
      [StarCreate, schemas.StarCreate],
    ] as const;
    for (const [schema, json] of checks) {
      const [example] = json.examples as unknown[];
      expect(schema.safeParse(example).success).toBe(true);
    }
  });

  it("documents the business rule as a 409 on stars", () => {
    const paths = doc.paths as Record<string, Record<string, Node>>;
    const stars = paths["/stars"];
    const star = paths["/stars/{id}"];
    expect(stars.post.responses).toHaveProperty("409");
    expect(star.put.responses).toHaveProperty("409");
    // Replacing a centre or a domain has no rule that could conflict.
    expect(paths["/hubs/{id}"].put.responses).not.toHaveProperty("409");
    expect(paths["/domains/{id}"].put.responses).not.toHaveProperty("409");
  });

  it("asks sky:read at the root and sky:write on every write to the sky", () => {
    const root = doc.security as unknown as Record<string, string[]>[];
    const scopeOf = (op: Node) => {
      const security = ((op.security as Record<string, string[]>[] | undefined) ?? root);
      return [...new Set(security.flatMap((requirement) => Object.values(requirement).flat()))];
    };
    expect(root).toEqual([
      { bearerAuth: ["sky:read"] },
      { password: ["sky:read"] },
      { cookieAuth: ["sky:read"] },
    ]);
    for (const [apiPath, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item as Node)) {
        if (apiPath === "/auth/token" || apiPath === "/openapi.json") continue;
        // Closing one's own session changes nothing in the sky: any session may do it.
        const reads = method === "get" || apiPath === "/auth/logout";
        const expected = reads ? ["sky:read"] : ["sky:write"];
        expect(scopeOf(op as Node), `${method} ${apiPath}`).toEqual(expected);
      }
    }
  });

  it("declares the scopes in the OAuth flow, and every scope it asks for", () => {
    const schemes = doc.components.securitySchemes;
    const declared = Object.keys(schemes.password.flows.password.scopes);
    expect(declared).toEqual(["sky:read", "sky:write"]);
    const used = JSON.stringify(doc.paths).match(/sky:[a-z]+/g) ?? [];
    for (const scope of used) expect(declared).toContain(scope);
  });

  it("describes 401 and 403 on every protected operation", () => {
    for (const [apiPath, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item as Node)) {
        const security = (op as Node).security as unknown[] | undefined;
        if (security && security.length === 0) continue;
        const responses = (op as Node).responses as Node;
        expect(Object.keys(responses), `${method} ${apiPath}`).toEqual(
          expect.arrayContaining(["401", "403"]),
        );
      }
    }
  });

  it("leaves only the token endpoint and the document itself public", () => {
    const open: string[] = [];
    for (const [apiPath, item] of Object.entries(doc.paths)) {
      for (const [method, op] of Object.entries(item as Node)) {
        const security = (op as Node).security as unknown[] | undefined;
        if (security && security.length === 0) open.push(`${method} ${apiPath}`);
      }
    }
    expect(open.sort()).toEqual(["get /openapi.json", "post /auth/token"]);
  });
});
