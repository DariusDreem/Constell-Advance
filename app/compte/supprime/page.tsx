import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { StatusPage } from "@/components/StatusPage";
import { createClient, getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Compte supprimé · Constellation" };

/** Where deleteAccount (lib/actions/account.ts) leads once the account is gone. */
export default async function AccountDeletedPage() {
  await connection();
  const supabase = await createClient();
  // Someone still signed in has not deleted anything: the page would lie to them.
  if (supabase && (await getSessionUser(supabase))) redirect("/compte");
  return (
    <StatusPage
      title="Ton compte est supprimé"
      actions={
        <Link href="/" className="btn btn-primary">
          Retour au ciel
        </Link>
      }
    >
      <p>
        Ton compte et ton ciel ont été effacés de la base. Tes réglages d&apos;affichage restent dans ce navigateur.
      </p>
    </StatusPage>
  );
}
