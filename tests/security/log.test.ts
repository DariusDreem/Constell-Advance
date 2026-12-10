import { beforeEach, describe, expect, it, vi } from "vitest";
import { actionFacts, logSecurityEvent, requestFacts, withoutQuery } from "../../lib/security/log";

/*
 * lib/security/log.ts writes one JSON line per security event. The line must
 * be readable by a machine, carry no secret, and not let a value forge
 * another line.
 */

let info: ReturnType<typeof vi.spyOn>;
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.restoreAllMocks();
  info = vi.spyOn(console, "info").mockImplementation(() => {});
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

function written(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls.map((call: unknown[]) => String(call[0]));
}

describe("logSecurityEvent", () => {
  it("écrit une ligne JSON datée, en avertissement pour un refus", () => {
    // Act
    logSecurityEvent("api.unauthenticated", { method: "GET", path: "/api/v1/sky", ip: "192.0.2.1" }, {
      reason: "no_session",
    });

    // Assert
    expect(info).not.toHaveBeenCalled();
    const [line] = written(warn);
    expect(JSON.parse(line)).toEqual({
      type: "security",
      level: "warn",
      event: "api.unauthenticated",
      time: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
      method: "GET",
      path: "/api/v1/sky",
      ip: "192.0.2.1",
      reason: "no_session",
    });
  });

  it("écrit un succès en information", () => {
    // Act
    logSecurityEvent("auth.token.issued", {}, { userId: "user-1" });

    // Assert
    expect(warn).not.toHaveBeenCalled();
    expect(JSON.parse(written(info)[0])).toMatchObject({ level: "info", userId: "user-1" });
  });

  it("garde une seule ligne quand une valeur contient des retours à la ligne", () => {
    // Act: a forged value tries to add a fake event of its own.
    logSecurityEvent("auth.token.refused", {}, {
      reason: 'x\n{"type":"security","event":"auth.token.issued"}',
    });

    // Assert
    const [line] = written(warn);
    expect(line.split("\n")).toHaveLength(1);
    expect(JSON.parse(line).event).toBe("auth.token.refused");
  });

  it("coupe les valeurs trop longues et omet les valeurs absentes", () => {
    // Act
    logSecurityEvent("csp.violation", { ip: null }, { blocked: "a".repeat(5000), directive: undefined });

    // Assert
    const entry = JSON.parse(written(warn)[0]);
    expect(entry.blocked).toHaveLength(201);
    expect(entry.ip).toBeNull();
    expect(entry).not.toHaveProperty("directive");
  });
});

describe("faits de la requête", () => {
  it("garde le chemin sans la query string et la première adresse de X-Forwarded-For", () => {
    // Act
    const facts = requestFacts(
      new Request("http://localhost/api/v1/stars?token=secret", {
        method: "DELETE",
        headers: { "x-forwarded-for": " 203.0.113.5 , 10.0.0.2" },
      }),
    );

    // Assert
    expect(facts).toEqual({ method: "DELETE", path: "/api/v1/stars", ip: "203.0.113.5" });
  });

  it("se rabat sur X-Real-IP, puis sur null", () => {
    expect(actionFacts(new Headers({ "x-real-ip": "198.51.100.2" }), "/login").ip).toBe(
      "198.51.100.2",
    );
    expect(actionFacts(new Headers(), "/login")).toEqual({ method: "POST", path: "/login", ip: null });
  });
});

describe("withoutQuery", () => {
  it.each([
    ["https://site.example/page?code=1#top", "https://site.example/page"],
    ["inline", "inline"],
    ["data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
    ["/relatif?x=1", "/relatif"],
  ])("%s → %s", (url, expected) => {
    expect(withoutQuery(url)).toBe(expected);
  });
});
