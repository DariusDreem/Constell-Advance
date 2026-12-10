import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureSecurityLog } from "../helpers/security-log";

/*
 * app/api/csp-report/route.ts receives the violations of the
 * Content-Security-Policy that browsers report, and writes them to the
 * security log: one event per violation, URLs without their query string.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const { POST } = await import("../../app/api/csp-report/route");

const noParams = { params: Promise.resolve({}) };

function report(body: string, type = "application/csp-report") {
  return POST(
    new NextRequest("http://localhost/api/csp-report", {
      method: "POST",
      headers: { "content-type": type, "x-forwarded-for": "192.0.2.9" },
      body,
    }),
    noParams,
  );
}

let securityLog: ReturnType<typeof captureSecurityLog>;

beforeEach(() => {
  vi.restoreAllMocks();
  securityLog = captureSecurityLog();
});

describe("rapports de violation CSP", () => {
  it("journalise un rapport report-uri (CSP niveau 2), sans la query string", async () => {
    // Act
    const response = await report(
      JSON.stringify({
        "csp-report": {
          "document-uri": "https://constellation.example/?code=secret-code",
          "violated-directive": "script-src-elem",
          "effective-directive": "script-src-elem",
          "blocked-uri": "https://evil.example/x.js?session=abc",
          disposition: "enforce",
        },
      }),
    );

    // Assert
    expect(response.status).toBe(204);
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "csp.violation",
        level: "warn",
        ip: "192.0.2.9",
        document: "https://constellation.example/",
        directive: "script-src-elem",
        blocked: "https://evil.example/x.js",
        disposition: "enforce",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/secret-code|session=abc/);
  });

  it("journalise les rapports de la Reporting API (report-to), et eux seuls", async () => {
    // Act
    const response = await report(
      JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: "https://constellation.example/login",
            effectiveDirective: "style-src-elem",
            blockedURL: "inline",
            disposition: "enforce",
          },
        },
        { type: "deprecation", body: { message: "autre chose" } },
      ]),
      "application/reports+json",
    );

    // Assert
    expect(response.status).toBe(204);
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        document: "https://constellation.example/login",
        directive: "style-src-elem",
        blocked: "inline",
      }),
    ]);
  });

  it("ne journalise que 10 violations par requête", async () => {
    // Arrange
    const one = { type: "csp-violation", body: { effectiveDirective: "img-src" } };

    // Act
    await report(JSON.stringify(Array.from({ length: 50 }, () => one)), "application/reports+json");

    // Assert
    expect(securityLog.events()).toHaveLength(10);
  });

  it("ignore un JSON qui n'est pas un rapport", async () => {
    // Act
    const response = await report(JSON.stringify({ hello: "world" }), "application/json");

    // Assert
    expect(response.status).toBe(204);
    expect(securityLog.events()).toEqual([]);
  });

  it("refuse un autre type de contenu, un JSON cassé et un corps trop gros", async () => {
    // Act
    const wrongType = await report("{}", "text/plain");
    const broken = await report("{", "application/csp-report");
    const huge = await report(JSON.stringify({ x: "a".repeat(20_000) }));

    // Assert
    expect([wrongType.status, broken.status, huge.status]).toEqual([415, 400, 413]);
    expect(securityLog.events()).toEqual([]);
  });
});
