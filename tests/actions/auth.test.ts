import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, signOut, signUp } from "../../lib/actions/auth";
import { NOT_CONFIGURED, type AuthState } from "../../lib/actions/types";
import { captureSecurityLog } from "../helpers/security-log";
import { ALICE } from "../helpers/sky-fixtures";

/*
 * lib/actions/auth.ts: sign in, sign up and sign out on the site. Supabase
 * Auth and the Next.js request helpers are replaced; what is tested is what
 * the form shows and where the user is sent.
 */

/** Next.js's redirect() throws to stop the action (bundled docs: functions/redirect.md). */
class Redirected extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}

const navigation = vi.hoisted(() => ({
  redirect: vi.fn((url: string): never => {
    throw new Redirected(url);
  }),
}));
vi.mock("next/navigation", () => navigation);

const requestHeaders = vi.hoisted(() => ({ origin: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
      ...(requestHeaders.origin ? { origin: requestHeaders.origin } : {}),
    }),
}));

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
}));
const supabaseServer = vi.hoisted(() => ({ configured: true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => (supabaseServer.configured ? { auth } : null),
}));

const EMPTY: AuthState = { error: null, notice: null };
const SIGN_UP_SENT =
  "Regarde tes emails : si cette adresse n'a pas encore de compte, tu y trouveras un lien pour l'activer. Si elle en a déjà un, connecte-toi.";
const WRONG_CREDENTIALS = "Email ou mot de passe incorrect.";

function form(email: string, password: string): FormData {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}

let securityLog: ReturnType<typeof captureSecurityLog>;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  securityLog = captureSecurityLog();
  supabaseServer.configured = true;
  requestHeaders.origin = "https://constellation.example";
});

describe("signIn", () => {
  it("connecte l'utilisateur et l'envoie sur son ciel", async () => {
    // Arrange
    auth.signInWithPassword.mockResolvedValue({ data: { user: { id: ALICE.id } }, error: null });

    // Act
    const attempt = signIn(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(Redirected);
    expect(navigation.redirect).toHaveBeenCalledWith("/");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "alice@exemple.fr",
      password: "motdepasse",
    });
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "auth.login.succeeded",
        level: "info",
        ip: "203.0.113.7",
        userId: ALICE.id,
      }),
    ]);
  });

  it("refuse un formulaire invalide sans interroger Supabase", async () => {
    // Act
    const state = await signIn(EMPTY, form("pas-un-email", "court"));

    // Assert
    expect(state).toEqual({ error: WRONG_CREDENTIALS, notice: null });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.login.refused", reason: "invalid_input" }),
    ]);
  });

  it("donne le même message pour un email inconnu et un mauvais mot de passe", async () => {
    // Arrange: one message only, so the form never tells which accounts exist.
    auth.signInWithPassword.mockResolvedValue({
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });

    // Act
    const state = await signIn(EMPTY, form("alice@exemple.fr", "mauvais-mdp"));

    // Assert
    expect(state).toEqual({ error: WRONG_CREDENTIALS, notice: null });
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it("journalise une connexion refusée sans l'email ni le mot de passe", async () => {
    // Arrange
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });

    // Act
    await signIn(EMPTY, form("alice@exemple.fr", "mauvais-mdp"));

    // Assert
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "auth.login.refused",
        level: "warn",
        method: "POST",
        path: "/login",
        ip: "203.0.113.7",
        reason: "invalid_credentials",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/alice@exemple\.fr|mauvais-mdp/);
  });

  it("explique qu'il faut d'abord confirmer son email", async () => {
    // Arrange
    auth.signInWithPassword.mockResolvedValue({ error: { code: "email_not_confirmed" } });

    // Act
    const state = await signIn(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state.error).toBe(
      "Ton email n'est pas encore confirmé : ouvre le lien reçu à l'inscription.",
    );
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.login.refused", reason: "email_not_confirmed" }),
    ]);
  });

  it("prévient quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.configured = false;

    // Act
    const state = await signIn(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state).toEqual({ error: NOT_CONFIGURED, notice: null });
  });
});

describe("signUp", () => {
  it("crée le compte et demande d'ouvrir le lien de confirmation", async () => {
    // Arrange
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    // Act
    const state = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state).toEqual({ error: null, notice: SIGN_UP_SENT });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "alice@exemple.fr",
      password: "motdepasse",
      options: { emailRedirectTo: "https://constellation.example/auth/callback" },
    });
    expect(securityLog.events()).toEqual([]);
  });

  it("connecte directement quand Supabase ne demande pas de confirmation", async () => {
    // Arrange
    auth.signUp.mockResolvedValue({ data: { session: { access_token: "…" } }, error: null });

    // Act
    const attempt = signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(Redirected);
    expect(navigation.redirect).toHaveBeenCalledWith("/");
  });

  it("n'indique pas d'adresse de retour quand la requête n'a pas d'origine", async () => {
    // Arrange
    requestHeaders.origin = null;
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });

    // Act
    await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ options: undefined }));
  });

  it.each([
    ["un email invalide", "alice", "motdepasse"],
    ["un mot de passe de moins de 8 caractères", "alice@exemple.fr", "court"],
    ["un mot de passe de plus de 72 caractères", "alice@exemple.fr", "x".repeat(73)],
    ["un mot de passe de 37 lettres accentuées (74 octets)", "alice@exemple.fr", "é".repeat(37)],
  ])("refuse %s sans interroger Supabase", async (_label, email, password) => {
    // Act
    const state = await signUp(EMPTY, form(email, password));

    // Assert
    expect(state).toEqual({
      error:
        "Entre un email valide et un mot de passe de 8 caractères au moins et 72 octets au plus (une lettre accentuée en compte deux).",
      notice: null,
    });
    expect(auth.signUp).not.toHaveBeenCalled();
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.signup.refused", reason: "invalid_input" }),
    ]);
  });

  it.each([
    ["email_address_not_authorized", /ne peut pas encore envoyer l'email .* page Confidentialité/],
    ["over_email_send_rate_limit", /Réessaie dans une heure/],
    ["over_request_rate_limit", /Trop de tentatives/],
    ["email_address_invalid", /adresse email est refusée/],
    ["weak_password", /mot de passe est trop facile à deviner/],
    ["signup_disabled", /inscriptions sont fermées/],
  ])("explique le refus %s de Supabase", async (code, message) => {
    // Arrange
    auth.signUp.mockResolvedValue({ data: { session: null }, error: { code } });

    // Act
    const state = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state).toEqual({ error: expect.stringMatching(message), notice: null });
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.signup.refused", reason: code }),
    ]);
  });

  it.each([
    ["une panne de Supabase", { code: "unexpected_failure" }, "unexpected_failure"],
    ["Supabase injoignable", { name: "AuthRetryableFetchError" }, "AuthRetryableFetchError"],
    ["une erreur sans nom ni code", {}, "unknown"],
  ])("garde le message général pour %s", async (_label, error, reason) => {
    // Arrange
    auth.signUp.mockResolvedValue({ data: { session: null }, error });

    // Act
    const state = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state).toEqual({
      error: "L'inscription a échoué. Vérifie ton email et réessaie.",
      notice: null,
    });
    expect(securityLog.events()).toEqual([
      expect.objectContaining({ event: "auth.signup.refused", reason }),
    ]);
  });

  it.each(["user_already_exists", "email_exists"])(
    "répond comme pour un nouveau compte quand l'email est déjà pris (%s)",
    async (code) => {
      // Arrange
      auth.signUp.mockResolvedValueOnce({ data: { session: null }, error: null });
      auth.signUp.mockResolvedValueOnce({ data: { session: null }, error: { code } });

      // Act
      const unknownEmail = await signUp(EMPTY, form("nouveau@exemple.fr", "motdepasse"));
      const knownEmail = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

      // Assert: the form never tells which accounts exist; the log keeps the reason.
      expect(knownEmail).toEqual(unknownEmail);
      expect(navigation.redirect).not.toHaveBeenCalled();
      expect(securityLog.events()).toEqual([
        expect.objectContaining({ event: "auth.signup.refused", reason: code }),
      ]);
    },
  );

  it("journalise une inscription refusée sans l'email ni le mot de passe", async () => {
    // Arrange: Supabase quotes the email in its message.
    auth.signUp.mockResolvedValue({
      data: { session: null },
      error: {
        name: "AuthApiError",
        code: "email_address_not_authorized",
        message: 'Email address "alice@exemple.fr" cannot be used as it is not authorized',
      },
    });

    // Act
    const state = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(securityLog.events()).toEqual([
      expect.objectContaining({
        event: "auth.signup.refused",
        level: "warn",
        method: "POST",
        path: "/register",
        ip: "203.0.113.7",
        reason: "email_address_not_authorized",
      }),
    ]);
    expect(securityLog.lines().join(" ")).not.toMatch(/alice@exemple\.fr|motdepasse/);
    expect(state.error).not.toContain("alice@exemple.fr");
  });

  it("prévient quand Supabase n'est pas configuré", async () => {
    // Arrange
    supabaseServer.configured = false;

    // Act
    const state = await signUp(EMPTY, form("alice@exemple.fr", "motdepasse"));

    // Assert
    expect(state).toEqual({ error: NOT_CONFIGURED, notice: null });
  });
});

describe("signOut", () => {
  it("ferme la session et renvoie à l'accueil", async () => {
    // Act
    const attempt = signOut();

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(Redirected);
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(navigation.redirect).toHaveBeenCalledWith("/");
  });

  it("renvoie à l'accueil même sans Supabase", async () => {
    // Arrange
    supabaseServer.configured = false;

    // Act
    const attempt = signOut();

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(Redirected);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
