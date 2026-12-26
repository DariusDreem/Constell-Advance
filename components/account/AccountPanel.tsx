import Link from "next/link";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { ExportData } from "@/components/account/ExportData";
import { Logo } from "@/components/Logo";
import { AnimationToggle } from "@/components/motion/AnimationToggle";
import { NOT_CONFIGURED } from "@/lib/actions/types";
import type { AccountUser } from "@/lib/constellation/types";

/**
 * The page « Mon compte » : what the user can do with their data, take it or
 * delete it. `user` is null only on a site without accounts (Supabase not
 * configured): the page then shows, with its actions disabled.
 */
export function AccountPanel({ user }: { user: AccountUser | null }) {
  return (
    <main id="contenu" tabIndex={-1} className="grid h-dvh place-items-center overflow-y-auto p-4">
      <div className="glass flex w-full max-w-lg flex-col gap-6 rounded-2xl p-7">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" aria-label="Constellation, accueil">
            <Logo />
          </Link>
          <AnimationToggle />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-semibold text-white">Mon compte</h1>
          {user && <p className="text-sm break-words text-white/70">{user.email}</p>}
        </div>

        {!user && (
          <p className="rounded-xl border border-amber-200/25 bg-amber-200/[0.07] p-3 text-xs leading-relaxed text-amber-100/90">
            {NOT_CONFIGURED}
          </p>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold text-white">Mes données</h2>
          <p className="text-sm leading-relaxed text-white/70">
            Un fichier JSON avec ton email, ton identifiant et tout ton ciel : centres, domaines, paliers et leurs
            liens.
          </p>
          <ExportData disabled={!user} />
        </section>

        <section className="flex flex-col gap-3 border-t border-white/[0.07] pt-6">
          <h2 className="font-display text-lg font-semibold text-white">Suppression</h2>
          <p className="text-sm leading-relaxed text-white/70">
            Exporte d&apos;abord tes données si tu veux les garder : après la suppression, personne ne peut les
            retrouver.
          </p>
          <DeleteAccount disabled={!user} />
        </section>

        <p className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/[0.07] pt-6 text-sm text-white/70">
          <Link href="/" className="link font-medium text-violet-200">
            Retour au ciel
          </Link>
          <Link href="/confidentialite" className="link font-medium text-violet-200">
            Confidentialité
          </Link>
        </p>
      </div>
    </main>
  );
}
