"use client";

import { useActionState, useId, useRef, useState } from "react";
import { deleteAccount } from "@/lib/actions/account";
import type { DeleteAccountState } from "@/lib/actions/types";

const INITIAL: DeleteAccountState = { error: null };

/**
 * « Supprimer mon compte », in two steps: the button opens a form that says
 * what is lost and asks for the password. The deletion cannot be undone, so
 * nothing happens before that form is sent (RGAA 11.12).
 */
export function DeleteAccount({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState(deleteAccount, INITIAL);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const ids = useId();
  const formId = `${ids}-form`;
  const hintId = `${ids}-hint`;

  return (
    <div className="flex flex-col items-start gap-4">
      <button
        ref={opener}
        type="button"
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={() => setOpen(!open)}
        className="btn btn-danger"
      >
        Supprimer mon compte
      </button>

      {open && (
        <form
          id={formId}
          action={action}
          className="flex w-full flex-col gap-4 rounded-xl border border-rose-300/30 bg-rose-400/[0.06] p-4"
        >
          <p id={hintId} className="text-sm leading-relaxed text-white/80">
            Ton compte et tout ton ciel seront effacés tout de suite, sans retour possible. Pour confirmer, tape ton
            mot de passe.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-white/70">Mot de passe</span>
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              aria-describedby={hintId}
            />
          </label>
          {state.error && (
            <p role="alert" className="text-sm text-rose-200">
              {state.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={disabled || pending} className="btn btn-danger">
              {pending ? "Suppression…" : "Supprimer définitivement"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                opener.current?.focus();
              }}
              className="btn btn-ghost"
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
