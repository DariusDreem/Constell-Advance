import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";

/**
 * Card shared by the 404 page and the error page: in French, with the
 * <main id="contenu"> that the "Aller au contenu" link of the layout aims at
 * (RGAA 8.7, 9.2, 12.7), and no inline style, which the Content-Security-Policy
 * would block.
 */
export function StatusPage({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-dvh place-items-center overflow-y-auto p-4">
      <div className="glass flex w-full max-w-sm flex-col gap-5 rounded-2xl p-7">
        <Link href="/" aria-label="Constellation, accueil" className="self-start">
          <Logo />
        </Link>
        <h1 className="font-display text-2xl font-semibold text-white">{title}</h1>
        <div className="text-sm leading-relaxed text-white/70">{children}</div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </main>
  );
}
