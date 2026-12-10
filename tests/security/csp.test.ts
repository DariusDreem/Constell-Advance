// @vitest-environment jsdom
// The Swagger page is read with the browser's HTML parser (DOMParser), as a
// browser reads it, rather than with regular expressions.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET as docsPage } from "../../app/api/docs/route";
import {
  API_POLICY,
  createNonce,
  CSP_REPORT_PATH,
  docsPolicy,
  pagePolicy,
  REPORTING_ENDPOINTS,
} from "../../lib/security/csp";

/*
 * lib/security/csp.ts writes the Content-Security-Policy of every response;
 * proxy.ts and app/api/docs/route.ts send it. These tests read the policies
 * the way a browser would: directive by directive.
 */

/** The directives of a policy, by name: "script-src 'self'" → { "script-src": ["'self'"] }. */
function directives(policy: string): Record<string, string[]> {
  return Object.fromEntries(
    policy.split(";").map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

describe("createNonce", () => {
  it("gives 128 random bits in base64, different on every call", () => {
    // Act
    const nonces = Array.from({ length: 50 }, createNonce);

    // Assert
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(atob(nonce)).toHaveLength(16);
    }
    expect(new Set(nonces).size).toBe(nonces.length);
  });
});

describe("pagePolicy : les pages du site", () => {
  const production = directives(pagePolicy("abc123"));

  it("ne laisse s'exécuter que les scripts qui portent le nonce de la requête", () => {
    expect(production["script-src"]).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(production["script-src"]).not.toContain("'unsafe-inline'");
    expect(production["script-src"]).not.toContain("'unsafe-eval'");
  });

  it("refuse les balises <style> sans nonce, mais garde les attributs style de React", () => {
    expect(production["style-src"]).toEqual(["'self'", "'nonce-abc123'"]);
    expect(production["style-src-attr"]).toEqual(["'unsafe-inline'"]);
  });

  it("interdit les cadres, les plugins, <base> et les formulaires vers d'autres sites", () => {
    expect(production["frame-ancestors"]).toEqual(["'none'"]);
    expect(production["object-src"]).toEqual(["'none'"]);
    expect(production["base-uri"]).toEqual(["'none'"]);
    expect(production["form-action"]).toEqual(["'self'"]);
    expect(production["default-src"]).toEqual(["'self'"]);
    expect(production["connect-src"]).toEqual(["'self'"]);
  });

  it("envoie les violations au point de rapport, sous les deux formats", () => {
    expect(production["report-uri"]).toEqual([CSP_REPORT_PATH]);
    expect(production["report-to"]).toEqual(["csp"]);
    expect(REPORTING_ENDPOINTS).toBe(`csp="${CSP_REPORT_PATH}"`);
  });

  it("en développement seulement, autorise eval et les styles du rechargement à chaud", () => {
    // Act
    const dev = directives(pagePolicy("abc123", { dev: true }));

    // Assert
    expect(dev["script-src"]).toContain("'unsafe-eval'");
    expect(dev["script-src"]).toContain("'nonce-abc123'");
    expect(dev["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
  });
});

describe("API_POLICY : les réponses JSON de l'API", () => {
  it("ne charge rien et ne s'affiche dans aucun cadre", () => {
    expect(directives(API_POLICY)).toEqual({
      "default-src": ["'none'"],
      "frame-ancestors": ["'none'"],
    });
  });
});

/** The Swagger page as a browser sees it: its headers, and its HTML parsed. */
async function docsDocument() {
  const response = docsPage();
  const document = new DOMParser().parseFromString(await response.text(), "text/html");
  const policy = directives(response.headers.get("content-security-policy") ?? "");
  return { response, document, policy };
}

describe("page Swagger (/api/docs)", () => {
  it("n'autorise que ses deux fichiers épinglés du CDN", () => {
    // Act
    const policy = directives(
      docsPolicy({ scriptUrl: "https://cdn/a.js", styleUrl: "https://cdn/a.css", inlineScriptHash: "sha256-x" }),
    );

    // Assert
    expect(policy["default-src"]).toEqual(["'none'"]);
    expect(policy["script-src"]).toEqual(["'sha256-x'", "https://cdn/a.js"]);
    expect(policy["style-src"]).toEqual(["https://cdn/a.css"]);
    expect(policy["connect-src"]).toEqual(["'self'"]);
    expect(policy["frame-ancestors"]).toEqual(["'none'"]);
  });

  it("envoie une politique dont le hash est celui de son unique script inline", async () => {
    // Act
    const { response, document, policy } = await docsDocument();

    // Assert: the browser hashes the text of the script as parsed.
    const inline = [...document.querySelectorAll("script:not([src])")].map(
      (script) => script.textContent ?? "",
    );
    expect(inline).toHaveLength(1);
    const hash = createHash("sha256").update(inline[0]).digest("base64");
    expect(policy["script-src"]).toContain(`'sha256-${hash}'`);
    expect(inline[0]).toContain("validatorUrl: null");
    expect(response.headers.get("reporting-endpoints")).toBe(REPORTING_ENDPOINTS);
  });

  it("charge chaque fichier du CDN avec son empreinte (SRI), et rien d'autre", async () => {
    // Act
    const { document, policy } = await docsDocument();

    // Assert
    const external = [...document.querySelectorAll("script[src], link[href]")];
    for (const element of external) {
      expect(element.getAttribute("integrity")).toMatch(/^sha384-/);
      expect(element.getAttribute("crossorigin")).toBe("anonymous");
    }
    const urls = external.map((element) => element.getAttribute("src") ?? element.getAttribute("href"));
    expect(urls.sort()).toEqual(
      [...policy["script-src"].filter((source) => source.startsWith("https:")), ...policy["style-src"]].sort(),
    );
  });
});
