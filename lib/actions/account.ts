"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { actionFacts, logSecurityEvent } from "@/lib/security/log";
import { deleteOwnAccount } from "@/lib/services/account";
import { runAction } from "./run";
import type { DeleteAccountState } from "./types";

/**
 * Deletes the signed-in account and everything it holds, confirmed by its
 * password. Both outcomes are logged, never with the email or the password.
 */
export async function deleteAccount(_previous: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const facts = actionFacts(await headers(), "/compte");
  const result = await runAction(async (session) => {
    const done = await deleteOwnAccount(session, formData.get("password"));
    const userId = session.user.id;
    if (done.ok) logSecurityEvent("account.deleted", facts, { userId });
    else logSecurityEvent("account.delete_refused", facts, { userId, reason: done.kind });
    return done;
  });
  if (!result.ok) return { error: result.error };
  redirect("/compte/supprime");
}
