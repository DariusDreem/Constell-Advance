import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "../../lib/actions/account";
import { READ_ONLY_SESSION, SESSION_EXPIRED, type Done } from "../../lib/services/result";
import type { Session, SignedIn } from "../../lib/services/session";
import { FakeDatabase } from "../helpers/fake-supabase";
import { captureSecurityLog } from "../helpers/security-log";
import { ALICE } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/actions/account.ts: what the « Supprimer mon compte » form sends. The
 * deletion itself has its own tests (tests/services/account.test.ts); here:
 * who may ask, what the form shows, where it leads and what the log keeps.
 */

/** Next.js's redirect() throws to stop the action (bundled docs: functions/redirect.md). */
class Redirected extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}
const navigation = vi.hoisted(() => ({ redirect: vi.fn<(url: string) => never>() }));
vi.mock("next/navigation", () => navigation);
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));

const session = vi.hoisted(() => ({ requireUser: vi.fn<() => Promise<Session>>() }));
vi.mock("@/lib/services/session", () => session);

const account = vi.hoisted(() => ({
  deleteOwnAccount: vi.fn<(session: SignedIn, password: unknown) => Promise<Done>>(),
}));
vi.mock("@/lib/services/account", () => account);

const PASSWORD = "motdepasse";

function form(password: string): FormData {
  const data = new FormData();
  data.set("password", password);
  return data;
}

let securityLog: ReturnType<typeof captureSecurityLog>;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  securityLog = captureSecurityLog();
  navigation.redirect.mockImplementation((url) => {
    throw new Redirected(url);
  });
  session.requireUser.mockResolvedValue({ ok: true, ...new FakeDatabase().as(ALICE) });
});

describe("deleteAccount", () => {
  it("supprime le compte de la session, l'écrit au journal et mène à la page de confirmation", async () => {
    // Arrange
    account.deleteOwnAccount.mockResolvedValue({ ok: true });

    // Act
    const attempt = deleteAccount({ error: null }, form(PASSWORD));

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(Redirected);
    expect(navigation.redirect).toHaveBeenCalledWith("/compte/supprime");
    expect(account.deleteOwnAccount).toHaveBeenCalledWith(expect.objectContaining({ user: ALICE }), PASSWORD);
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "account.deleted",
        level: "info",
        path: "/compte",
        ip: "203.0.113.7",
        userId: ALICE.id,
      }),
    ]);
  });

  it("montre le refus et le journalise, sans l'email ni le mot de passe", async () => {
    // Arrange
    account.deleteOwnAccount.mockResolvedValue({ ok: false, kind: "forbidden", error: "Mot de passe incorrect." });

    // Act
    const state = await deleteAccount({ error: null }, form(PASSWORD));

    // Assert
    expect(state).toEqual({ error: "Mot de passe incorrect." });
    expect(navigation.redirect).not.toHaveBeenCalled();
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "account.delete_refused",
        level: "warn",
        userId: ALICE.id,
        reason: "forbidden",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toContain(PASSWORD);
    expect(securityLog.lines().join(" ")).not.toContain(ALICE.email);
  });

  it("ne supprime rien quand la session a expiré", async () => {
    // Arrange
    session.requireUser.mockResolvedValue({ ok: false, kind: "unauthenticated", error: SESSION_EXPIRED });

    // Act
    const state = await deleteAccount({ error: null }, form(PASSWORD));

    // Assert
    expect(state).toEqual({ error: SESSION_EXPIRED });
    expect(account.deleteOwnAccount).not.toHaveBeenCalled();
  });

  it("ne supprime rien pour une session sans le scope sky:write", async () => {
    // Arrange
    session.requireUser.mockResolvedValue({
      ok: true,
      ...new FakeDatabase().as(ALICE, { scopes: ["sky:read"] }),
    });

    // Act
    const state = await deleteAccount({ error: null }, form(PASSWORD));

    // Assert
    expect(state).toEqual({ error: READ_ONLY_SESSION });
    expect(account.deleteOwnAccount).not.toHaveBeenCalled();
  });
});
