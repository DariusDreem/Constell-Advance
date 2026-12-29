"use client";

import Link from "next/link";
import { LogOutIcon, UserIcon } from "@/components/icons";
import { signOut } from "@/lib/actions/auth";
import type { AccountUser } from "@/lib/constellation/types";

/** Way to the privacy page, for visitors and users alike; the collapsed bar has no room for it. */
function PrivacyLink() {
  return (
    <Link href="/confidentialite" className="link self-start text-xs text-white/60 hover:text-white/80">
      Confidentialité
    </Link>
  );
}

/** Bottom-left of the sidebar: sign in / sign up, or the signed-in account and its page. */
export function AccountSection({ user, collapsed }: { user: AccountUser | null; collapsed: boolean }) {
  if (!user) {
    return collapsed ? (
      <div className="flex justify-center border-t border-white/[0.07] p-3">
        <Link
          href="/login"
          aria-label="Connexion"
          title="Connexion"
          className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-white/80 transition-colors hover:bg-white/10"
        >
          <UserIcon />
        </Link>
      </div>
    ) : (
      <div className="flex flex-col gap-2 border-t border-white/[0.07] p-3">
        <Link href="/login" className="btn btn-ghost">
          Connexion
        </Link>
        <Link href="/register" className="btn btn-primary">
          Inscription
        </Link>
        <PrivacyLink />
      </div>
    );
  }

  const initial = (user.email[0] ?? "?").toUpperCase();
  const avatar = (
    <span
      aria-hidden
      title={user.email}
      className="font-display grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-300/90 to-fuchsia-400/80 text-sm font-semibold text-[#0b0618]"
    >
      {initial}
    </span>
  );
  const logout = (
    <form action={signOut}>
      <button
        type="submit"
        aria-label="Déconnexion"
        title="Déconnexion"
        className="grid h-8 w-8 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white"
      >
        <LogOutIcon />
      </button>
    </form>
  );

  return collapsed ? (
    <div className="flex flex-col items-center gap-2 border-t border-white/[0.07] p-3">
      <Link href="/compte" aria-label={`Mon compte : ${user.email}`} className="rounded-full">
        {avatar}
      </Link>
      {logout}
    </div>
  ) : (
    <div className="flex flex-col gap-2 border-t border-white/[0.07] p-3">
      <div className="flex items-center gap-2">
        <Link
          href="/compte"
          className="group flex min-w-0 flex-1 items-center gap-2 rounded-full pr-2 transition-colors hover:bg-white/10"
        >
          {avatar}
          <span className="flex min-w-0 flex-col text-xs">
            <span className="font-medium text-white/85 group-hover:text-white">Mon compte</span>{" "}
            <span className="truncate text-white/60">{user.email}</span>
          </span>
        </Link>
        {logout}
      </div>
      <PrivacyLink />
    </div>
  );
}
