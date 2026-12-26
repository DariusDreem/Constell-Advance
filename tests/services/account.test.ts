import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_CONFIGURED } from "../../lib/actions/types";
import {
  DELETE_FAILED,
  deleteOwnAccount,
  TOO_MANY_ATTEMPTS,
  WRONG_PASSWORD,
} from "../../lib/services/account";
import { MIGRATION_MISSING } from "../../lib/services/result";
import { AUTH_UNAVAILABLE } from "../../lib/services/session";
import { FakeDatabase, MISSING_FUNCTION } from "../helpers/fake-supabase";
import {
  ALICE,
  BOB,
  DOMAIN_BOB,
  DOMAIN_SPORT,
  domainRow,
  HUB_ALICE,
  HUB_BOB,
  hubRow,
  linkRow,
  STAR_10KM,
  STAR_5KM,
  STAR_BOB,
  starRow,
} from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/account.ts: a user deletes their own account. The password is
 * checked by Supabase Auth on a client of its own (replaced here), then the
 * database function of migration 0005 does the deletion (in-memory fake).
 */

const verifier = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signOut: vi.fn() }));
const supabaseServer = vi.hoisted(() => ({
  createClient: vi.fn(),
  verifySession: vi.fn(),
  createTokenClient: vi.fn<(token?: string) => SupabaseClient | null>(),
}));
vi.mock("@/lib/supabase/server", () => supabaseServer);

const PASSWORD = "motdepasse";
const SKY_TABLES = ["hubs", "domains", "stars", "star_prerequisites", "sky_settings", "token_scopes"] as const;

let db: FakeDatabase;

/** How many rows of the whole database belong to `userId`. */
const rowsOf = (userId: string) =>
  SKY_TABLES.flatMap((table) => db.rows(table)).filter((row) => row.user_id === userId).length;

beforeEach(() => {
  vi.resetAllMocks();
  supabaseServer.createTokenClient.mockReturnValue({ auth: verifier } as unknown as SupabaseClient);
  verifier.signInWithPassword.mockResolvedValue({ data: { user: { id: ALICE.id } }, error: null });
  verifier.signOut.mockResolvedValue({ error: null });
  db = new FakeDatabase()
    .seed("hubs", [hubRow(HUB_ALICE, ALICE), hubRow(HUB_BOB, BOB)])
    .seed("domains", [domainRow(DOMAIN_SPORT, ALICE), domainRow(DOMAIN_BOB, BOB)])
    .seed("stars", [
      starRow(STAR_5KM, ALICE),
      starRow(STAR_10KM, ALICE),
      starRow(STAR_BOB, BOB, { domainId: DOMAIN_BOB }),
    ])
    .seed("star_prerequisites", [linkRow(STAR_10KM, STAR_5KM, ALICE)])
    .seed("sky_settings", [{ user_id: ALICE.id, main_x: 0, main_y: 0 }]);
});

describe("deleteOwnAccount", () => {
  it("supprime le compte et toutes ses données, puis ferme la session du site", async () => {
    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(db.deletedAccounts).toEqual([ALICE.id]);
    expect(rowsOf(ALICE.id)).toBe(0);
    expect(db.signOuts).toEqual([{ userId: ALICE.id, token: null, scope: "local" }]);
  });

  it("ne touche pas aux données d'un autre utilisateur", async () => {
    // Arrange
    const before = rowsOf(BOB.id);

    // Act
    await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(before).toBe(3);
    expect(rowsOf(BOB.id)).toBe(before);
  });

  it("vérifie le mot de passe avec l'email de la session, puis ferme la session ouverte pour cela", async () => {
    // Act
    await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(supabaseServer.createTokenClient).toHaveBeenCalledWith();
    expect(verifier.signInWithPassword).toHaveBeenCalledWith({ email: ALICE.email, password: PASSWORD });
    expect(verifier.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it.each([
    ["un mot de passe trop court", "court"],
    ["un mot de passe absent", null],
  ])("refuse %s sans interroger Supabase", async (_label, password) => {
    // Act
    const result = await deleteOwnAccount(db.as(ALICE), password);

    // Assert
    expect(result).toEqual({ ok: false, kind: "forbidden", error: WRONG_PASSWORD });
    expect(verifier.signInWithPassword).not.toHaveBeenCalled();
    expect(db.deletedAccounts).toEqual([]);
  });

  it.each([
    ["un mauvais mot de passe", { status: 400, code: "invalid_credentials" }, "forbidden", WRONG_PASSWORD],
    ["trop de tentatives", { status: 429 }, "unavailable", TOO_MANY_ATTEMPTS],
    ["une panne de Supabase Auth", { status: 502 }, "unavailable", AUTH_UNAVAILABLE],
    ["une requête restée sans réponse", { message: "fetch failed" }, "unavailable", AUTH_UNAVAILABLE],
  ])("ne supprime rien après %s", async (_label, error, kind, message) => {
    // Arrange
    verifier.signInWithPassword.mockResolvedValue({ data: { user: null }, error });

    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(result).toEqual({ ok: false, kind, error: message });
    expect(db.deletedAccounts).toEqual([]);
    expect(db.signOuts).toEqual([]);
  });

  it("ne supprime rien si le mot de passe est celui d'un autre compte", async () => {
    // Arrange: the email of the session now belongs to Bob.
    verifier.signInWithPassword.mockResolvedValue({ data: { user: { id: BOB.id } }, error: null });

    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(result).toMatchObject({ ok: false, kind: "forbidden" });
    expect(db.deletedAccounts).toEqual([]);
  });

  it("explique qu'une migration manque tant que la fonction n'existe pas dans la base", async () => {
    // Arrange
    db.failNextRpc(MISSING_FUNCTION);

    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert: still signed in, nothing lost.
    expect(result).toEqual({ ok: false, kind: "unavailable", error: MIGRATION_MISSING });
    expect(rowsOf(ALICE.id)).toBeGreaterThan(0);
    expect(db.signOuts).toEqual([]);
  });

  it("laisse la base refuser une session en lecture seule, même si le site l'avait laissée passer", async () => {
    // Act
    const result = await deleteOwnAccount(db.as(ALICE, { scopes: ["sky:read"] }), PASSWORD);

    // Assert
    expect(result).toEqual({ ok: false, kind: "failed", error: DELETE_FAILED });
    expect(db.deletedAccounts).toEqual([]);
  });

  it("répond « supprimé » même si Supabase ne connaît déjà plus la session à fermer", async () => {
    // Arrange
    db.failNextSignOut({ status: 500, message: "Internal error" });

    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(result).toEqual({ ok: true });
  });

  it("prévient quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(null);

    // Act
    const result = await deleteOwnAccount(db.as(ALICE), PASSWORD);

    // Assert
    expect(result).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
  });
});
