import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AccountPanel } from "@/components/account/AccountPanel";
import { createClient, getSessionUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mon compte · Constellation" };

/** The signed-in user's account; a visitor is sent to the sign-in page. */
export default async function AccountPage() {
  // The Supabase client reads the clock as soon as it starts: wait for the request (see lib/data.ts).
  await connection();
  const supabase = await createClient();
  const user = supabase ? await getSessionUser(supabase) : null;
  if (supabase && !user) redirect("/login");
  return <AccountPanel user={user} />;
}
