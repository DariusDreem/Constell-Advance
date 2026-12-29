"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { actionFacts, logSecurityEvent } from "@/lib/security/log";
import { createClient } from "@/lib/supabase/server";
import { credentialsSchema } from "@/lib/validation";
import { NOT_CONFIGURED, type AuthState } from "./types";

const fail = (error: string): AuthState => ({ error, notice: null });

/** A refused sign-in on the site, logged with its reason (never the email). */
async function loginRefused(reason: string): Promise<void> {
  logSecurityEvent("auth.login.refused", actionFacts(await headers(), "/login"), { reason });
}

/** A refused sign-up on the site, logged with its reason (never the email). */
async function signUpRefused(reason: string): Promise<void> {
  logSecurityEvent("auth.signup.refused", actionFacts(await headers(), "/register"), { reason });
}

/**
 * Shown for a new email and for one that already has an account, so the form
 * never tells which accounts exist. True in both cases.
 */
const SIGN_UP_SENT =
  "Regarde tes emails : si cette adresse n'a pas encore de compte, tu y trouveras un lien pour l'activer. Si elle en a déjà un, connecte-toi.";

/**
 * Supabase Auth's codes for an email that already has an account. It hides
 * them only when both emails and phones have to be confirmed in the project's
 * settings, so the site does not count on it.
 */
const ACCOUNT_EXISTS = new Set(["user_already_exists", "email_exists"]);

const SIGN_UP_FAILED = "L'inscription a échoué. Vérifie ton email et réessaie.";

/**
 * What to tell someone whose sign-up Supabase Auth refuses, by error code
 * (https://supabase.com/docs/guides/auth/debugging/error-codes). Any other
 * code gets the general message.
 */
const SIGN_UP_ERRORS = new Map<string, string>([
  [
    // Supabase's default email service only writes to the project's team.
    "email_address_not_authorized",
    "Le site ne peut pas encore envoyer l'email de confirmation à cette adresse. Écris au responsable du site : son contact est sur la page Confidentialité.",
  ],
  [
    "over_email_send_rate_limit",
    "Le site a envoyé trop d'emails en peu de temps. Réessaie dans une heure.",
  ],
  ["over_request_rate_limit", "Trop de tentatives. Réessaie dans quelques minutes."],
  ["email_address_invalid", "Cette adresse email est refusée. Utilise une adresse qui existe vraiment."],
  ["weak_password", "Ce mot de passe est trop facile à deviner. Choisis-en un plus long ou plus varié."],
  ["signup_disabled", "Les inscriptions sont fermées pour le moment."],
]);

export async function signIn(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    await loginRefused("invalid_input");
    return fail("Email ou mot de passe incorrect.");
  }

  const supabase = await createClient();
  if (!supabase) return fail(NOT_CONFIGURED);

  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_not_confirmed") {
    await loginRefused("email_not_confirmed");
    return fail("Ton email n'est pas encore confirmé : ouvre le lien reçu à l'inscription.");
  }
  if (error) {
    await loginRefused(error.code ?? "invalid_credentials");
    return fail("Email ou mot de passe incorrect.");
  }
  logSecurityEvent("auth.login.succeeded", actionFacts(await headers(), "/login"), {
    userId: data.user?.id ?? null,
  });
  redirect("/");
}

export async function signUp(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    await signUpRefused("invalid_input");
    return fail(
      "Entre un email valide et un mot de passe de 8 caractères au moins et 72 octets au plus (une lettre accentuée en compte deux).",
    );
  }

  const supabase = await createClient();
  if (!supabase) return fail(NOT_CONFIGURED);

  const origin = (await headers()).get("origin");
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: origin ? { emailRedirectTo: `${origin}/auth/callback` } : undefined,
  });
  if (error) {
    // Never error.message: Supabase can quote the email in it. Without a code
    // (Supabase out of reach), the name of the error says what happened.
    const code = error.code ?? "";
    await signUpRefused(code || error.name || "unknown");
    if (ACCOUNT_EXISTS.has(code)) return { error: null, notice: SIGN_UP_SENT };
    return fail(SIGN_UP_ERRORS.get(code) ?? SIGN_UP_FAILED);
  }
  if (data.session) redirect("/");
  return { error: null, notice: SIGN_UP_SENT };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
