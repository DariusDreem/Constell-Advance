"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { Logo } from "@/components/Logo";
import { AnimationToggle } from "@/components/motion/AnimationToggle";
import { signIn, signUp } from "@/lib/actions/auth";
import { NOT_CONFIGURED, type AuthState } from "@/lib/actions/types";

const INITIAL: AuthState = { error: null, notice: null };

const COPY = {
  login: {
    title: "Retrouve ton ciel",
    submit: "Connexion",
    pending: "Connexion…",
    other: "Pas encore de compte ?",
    otherLink: "Inscription",
    otherHref: "/register",
  },
  register: {
    title: "Crée ton ciel",
    submit: "Inscription",
    pending: "Création…",
    other: "Déjà un compte ?",
    otherLink: "Connexion",
    otherHref: "/login",
  },
} as const;

/** Sign-in / sign-up card. `configured` is false until the Supabase keys are set. */
export function AuthForm({ mode, configured }: { mode: "login" | "register"; configured: boolean }) {
  const [state, action, pending] = useActionState(mode === "login" ? signIn : signUp, INITIAL);
  const copy = COPY[mode];
  const hintId = useId();

  return (
    <main id="contenu" tabIndex={-1} className="grid h-dvh place-items-center overflow-y-auto p-4">
      <div className="glass flex w-full max-w-sm flex-col gap-6 rounded-2xl p-7">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Constellation, accueil">
            <Logo />
          </Link>
          <AnimationToggle />
        </div>
        <h1 className="font-display text-2xl font-semibold text-white">{copy.title}</h1>

        {!configured && (
          <p className="rounded-xl border border-amber-200/25 bg-amber-200/[0.07] p-3 text-xs leading-relaxed text-amber-100/90">
            {NOT_CONFIGURED}
          </p>
        )}

        <form action={action} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-white/70">Email</span>
            <input className="field" type="email" name="email" autoComplete="email" required />
          </label>
          {/* The length rule is the field's description, not part of its name. */}
          <div className="flex flex-col gap-1.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-white/70">Mot de passe</span>
              <input
                className="field"
                type="password"
                name="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={8}
                required
                aria-describedby={mode === "register" ? hintId : undefined}
              />
            </label>
            {mode === "register" && (
              <p id={hintId} className="text-xs text-white/60">
                8 caractères minimum.
              </p>
            )}
          </div>

          {state.error && (
            <p role="alert" className="text-sm text-rose-200">
              {state.error}
            </p>
          )}
          {state.notice && (
            <p role="status" className="text-sm text-emerald-200">
              {state.notice}
            </p>
          )}

          <button type="submit" disabled={pending || !configured} className="btn btn-primary mt-1 py-2.5">
            {pending ? copy.pending : copy.submit}
          </button>
        </form>

        <p className="text-sm text-white/55">
          {copy.other}{" "}
          <Link href={copy.otherHref} className="link font-medium text-violet-200">
            {copy.otherLink}
          </Link>
        </p>
        {/* Said where the data is collected (GDPR, article 13). */}
        <p className="text-sm text-white/55">
          Ce que le site garde sur toi :{" "}
          <Link href="/confidentialite" className="link font-medium text-violet-200">
            Confidentialité
          </Link>
        </p>
      </div>
    </main>
  );
}
