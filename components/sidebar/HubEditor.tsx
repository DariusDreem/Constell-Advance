"use client";

import { useState, type FormEvent } from "react";
import { TrashIcon } from "@/components/icons";

interface HubEditorProps {
  initialName?: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  /** Present when editing an existing centre. */
  onDelete?: () => void;
}

/** Inline form to create, rename or delete a centre. */
export function HubEditor({ initialName = "", onSave, onCancel, onDelete }: HubEditorProps) {
  const [name, setName] = useState(initialName);
  const [confirming, setConfirming] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onSave(trimmed);
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
    >
      {/* A visible label, not only a placeholder that disappears once the
          field is filled (RGAA 11.1). */}
      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-white/60">Nom du centre</span>
        <input
          autoFocus
          className="field"
          value={name}
          maxLength={40}
          placeholder="ex. Vie pro"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="flex items-center gap-1.5">
        <button type="submit" disabled={!name.trim()} className="btn btn-primary px-3 py-1 text-xs">
          OK
        </button>
        <button type="button" onClick={onCancel} className="btn btn-ghost px-3 py-1 text-xs">
          Annuler
        </button>
        {onDelete &&
          (confirming ? (
            <button type="button" onClick={onDelete} className="btn btn-danger ml-auto px-2.5 py-1 text-xs">
              Supprimer
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              aria-label="Supprimer le centre"
              title="Supprimer le centre"
              className="ml-auto grid h-7 w-7 place-items-center rounded-full text-white/60 transition-colors hover:bg-rose-400/15 hover:text-rose-200"
            >
              <TrashIcon width={14} height={14} />
            </button>
          ))}
      </div>
      {confirming && (
        <p className="text-[11px] leading-snug text-white/60">
          Ses domaines et leurs paliers retournent autour du centre principal.
        </p>
      )}
    </form>
  );
}
