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
  if (error) return fail("L'inscription a échoué. Vérifie ton email et réessaie.");
  if (data.session) redirect("/");
  return {
    error: null,
    notice: "Compte créé. Ouvre le lien reçu par email pour l'activer, puis connecte-toi.",
  };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
