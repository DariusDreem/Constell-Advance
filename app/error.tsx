"use client";

import Link from "next/link";
import { StatusPage } from "@/components/StatusPage";

/**
 * Shown when a page fails while rendering. Error boundaries are Client
 * Components and cannot export `metadata`, hence the React <title>. The
 * message of the error is never shown: in production it is a generic text, and
 * the server logs hold the details. Its `digest` links the two.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <StatusPage
      title="Une erreur est survenue"
      actions={
        <>
          <button type="button" onClick={() => retry()} className="btn btn-primary">
            Réessayer
          </button>
          <Link href="/" className="btn btn-ghost">
            Retour au ciel
          </Link>
        </>
      }
    >
      <title>Erreur · Constellation</title>
      <p>La page n&apos;a pas pu s&apos;afficher. Réessaie dans un instant ; si l&apos;erreur revient, recharge la page.</p>
      {digest && <p className="mt-2 text-xs text-white/60">Référence de l&apos;erreur : {digest}</p>}
    </StatusPage>
  );
}
