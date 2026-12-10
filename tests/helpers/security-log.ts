import { vi } from "vitest";

/** One line of the security log (lib/security/log.ts), parsed. */
export type LoggedEvent = Record<string, unknown> & { event: string; level: string };

/**
 * Catches what lib/security/log.ts writes, instead of printing it: `events()`
 * gives the security events written since the call, `lines()` the raw lines
 * (to check that no secret was written).
 */
export function captureSecurityLog() {
  const raw: string[] = [];
  const keep = (line: unknown) => {
    if (typeof line === "string" && line.includes('"type":"security"')) raw.push(line);
  };
  vi.spyOn(console, "info").mockImplementation(keep);
  vi.spyOn(console, "warn").mockImplementation(keep);
  return {
    lines: () => [...raw],
    events: () => raw.map((line) => JSON.parse(line) as LoggedEvent),
  };
}
