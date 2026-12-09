import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOT_CONFIGURED } from "../../lib/actions/types";
import type { AccountUser } from "../../lib/constellation/types";
import { requireUser, userFromToken } from "../../lib/services/session";
import { ALICE } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

/*
 * lib/services/session.ts is the door of every write: no Supabase client, or
 * no verified user, and nothing reaches the services. The Supabase helpers
 * (cookies, token check) are replaced here; they are not under test.
 */

const supabaseServer = vi.hoisted(() => ({
  createClient: vi.fn<() => Promise<SupabaseClient | null>>(),
  createTokenClient: vi.fn<(token?: string) => SupabaseClient | null>(),
  getSessionUser: vi.fn<(client: SupabaseClient, token?: string) => Promise<AccountUser | null>>(),
}));
vi.mock("@/lib/supabase/server", () => supabaseServer);

const client = { from: vi.fn() } as unknown as SupabaseClient;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("requireUser : utilisateur connecté sur le site (cookie)", () => {
  it("donne le client et l'utilisateur dont la session est valide", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(client);
    supabaseServer.getSessionUser.mockResolvedValue(ALICE);

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({ ok: true, supabase: client, user: ALICE });
    expect(supabaseServer.getSessionUser).toHaveBeenCalledWith(client);
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(null);

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
    expect(supabaseServer.getSessionUser).not.toHaveBeenCalled();
  });

  it("répond « non authentifié » quand la session a expiré", async () => {
    // Arrange
    supabaseServer.createClient.mockResolvedValue(client);
    supabaseServer.getSessionUser.mockResolvedValue(null);

    // Act
    const session = await requireUser();

    // Assert
    expect(session).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "Ta session a expiré : reconnecte-toi.",
    });
  });
});

describe("userFromToken : utilisateur de l'API (jeton Bearer)", () => {
  it("donne l'utilisateur à qui appartient un jeton valide", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.getSessionUser.mockResolvedValue(ALICE);

    // Act
    const session = await userFromToken("jeton-valide");

    // Assert
    expect(session).toEqual({ ok: true, supabase: client, user: ALICE });
    expect(supabaseServer.createTokenClient).toHaveBeenCalledWith("jeton-valide");
    expect(supabaseServer.getSessionUser).toHaveBeenCalledWith(client, "jeton-valide");
  });

  it("répond « indisponible » quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(null);

    // Act
    const session = await userFromToken("jeton");

    // Assert
    expect(session).toEqual({ ok: false, kind: "unavailable", error: NOT_CONFIGURED });
  });

  it("répond « non authentifié » pour un jeton invalide ou expiré", async () => {
    // Arrange
    supabaseServer.createTokenClient.mockReturnValue(client);
    supabaseServer.getSessionUser.mockResolvedValue(null);

    // Act
    const session = await userFromToken("jeton-expiré");

    // Assert
    expect(session).toEqual({
      ok: false,
      kind: "unauthenticated",
      error: "Ce jeton est invalide ou expiré.",
    });
  });
});
