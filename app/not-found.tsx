import type { Metadata } from "next";
import Link from "next/link";
import { StatusPage } from "@/components/StatusPage";

export const metadata: Metadata = { title: "Page introuvable · Constellation" };

/** Any unknown address, and any notFound() call (status 404). */
export default function NotFound() {
  return (
    <StatusPage
      title="Cette page n'existe pas"
      actions={
        <Link href="/" className="btn btn-primary">
          Retour au ciel
        </Link>
      }
    >
      <p>L&apos;adresse est peut-être mal saisie, ou la page a été déplacée.</p>
    </StatusPage>
  );
}
