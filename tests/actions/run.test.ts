import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAction } from "../../lib/actions/run";
import { READ_ONLY_SESSION, type Done } from "../../lib/services/result";
import type { Session, SignedIn } from "../../lib/services/session";
import { FakeDatabase } from "../helpers/fake-supabase";
import { ALICE } from "../helpers/sky-fixtures";

vi.mock("server-only", () => ({}));

const session = vi.hoisted(() => ({ requireUser: vi.fn<() => Promise<Session>>() }));
vi.mock("@/lib/services/session", () => session);

/*
 * lib/actions/run.ts is what every Server Action of the site goes through:
 * it checks the session, runs the service and keeps only what the browser
 * needs, success or the message to show.
 */

let signedIn: SignedIn;

beforeEach(() => {
  vi.resetAllMocks();
  signedIn = new FakeDatabase().as(ALICE);
  session.requireUser.mockResolvedValue({ ok: true, ...signedIn });
});

describe("runAction", () => {
  it("exécute la tâche pour l'utilisateur connecté et répond par un succès", async () => {
    // Arrange
    const task = vi.fn(async (): Promise<Done> => ({ ok: true, created: true }));

    // Act
    const result = await runAction(task);

    // Assert
    expect(result).toEqual({ ok: true });
    expect(task).toHaveBeenCalledWith(expect.objectContaining({ user: ALICE }));
  });

  it("n'exécute rien et renvoie le message quand la session a expiré", async () => {
    // Arrange
    session.requireUser.mockResolvedValue({
      ok: false,
      kind: "unauthenticated",
      error: "Ta session a expiré : reconnecte-toi.",
    });
    const task = vi.fn();

    // Act
    const result = await runAction(task);

    // Assert
    expect(result).toEqual({ ok: false, error: "Ta session a expiré : reconnecte-toi." });
    expect(task).not.toHaveBeenCalled();
  });

  it("n'exécute rien pour une session sans le scope sky:write", async () => {
    // Arrange: a read-only API token put in the site's cookie by hand.
    session.requireUser.mockResolvedValue({
      ok: true,
      ...new FakeDatabase().as(ALICE, { scopes: ["sky:read"] }),
    });
    const task = vi.fn();

    // Act
    const result = await runAction(task);

    // Assert
    expect(result).toEqual({ ok: false, error: READ_ONLY_SESSION });
    expect(task).not.toHaveBeenCalled();
  });

  it("ne renvoie au navigateur que le message d'un refus, sans le détail des champs", async () => {
    // Arrange
    const task = async (): Promise<Done> => ({
      ok: false,
      kind: "invalid",
      error: "Ce palier n'est pas valide.",
      issues: [{ path: "title", message: "Donne un titre au palier." }],
    });

    // Act
    const result = await runAction(task);

    // Assert
    expect(result).toEqual({ ok: false, error: "Ce palier n'est pas valide." });
  });

  it("considère comme un succès la suppression de ce qui n'existe déjà plus (idempotent)", async () => {
    // Arrange
    const task = async (): Promise<Done> => ({ ok: false, kind: "not_found", error: "Absent." });

    // Act
    const result = await runAction(task, { idempotent: true });

    // Assert
    expect(result).toEqual({ ok: true });
  });

  it("signale l'absence quand l'action n'est pas idempotente", async () => {
    // Arrange
    const task = async (): Promise<Done> => ({ ok: false, kind: "not_found", error: "Absent." });

    // Act
    const result = await runAction(task);

    // Assert
    expect(result).toEqual({ ok: false, error: "Absent." });
  });

  it("transmet les autres refus même pour une action idempotente", async () => {
    // Arrange
    const task = async (): Promise<Done> => ({ ok: false, kind: "failed", error: "Échec." });

    // Act
    const result = await runAction(task, { idempotent: true });

    // Assert
    expect(result).toEqual({ ok: false, error: "Échec." });
  });
});
