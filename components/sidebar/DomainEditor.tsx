"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownIcon, ArrowUpIcon, TrashIcon } from "@/components/icons";
import { DOMAIN_COLOR_NAMES, DOMAIN_COLORS } from "@/lib/constellation/palette";

export interface HubOption {
  id: string;
  name: string;
}

interface DomainEditorProps {
  initialName?: string;
  initialColor: string;
  /** Centres the domain can live in; the choice is shown when there is more than one. */
  hubOptions?: HubOption[];
  initialHubId?: string;
  onSave: (values: { name: string; color: string; hubKey: string }) => void;
  onCancel: () => void;
  /** Present when editing an existing domain. */
  onDelete?: () => void;
  /**
   * Moves the domain one place up or down among its centre's domains: the
   * keyboard and single-click alternative to dragging it (WCAG 2.1.1, 2.5.7).
   * Absent when it cannot move that way.
   */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** Shows the two move buttons (existing domains only). */
  movable?: boolean;
}

/** Inline form to create or edit a domain: name, colour, centre, and deletion. */
export function DomainEditor({
  initialName = "",
  initialColor,
  hubOptions = [],
  initialHubId = "",
  onSave,
  onCancel,
  onDelete,
  onMoveUp,
  onMoveDown,
  movable = false,
}: DomainEditorProps) {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [hubKey, setHubKey] = useState(initialHubId);
  const [confirming, setConfirming] = useState(false);
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  // Moving the domain moves this form in the page, which can make the browser
  // drop the focus: once the list is redrawn, the focus goes back to the
  // button pressed, or to the other one when the domain reached the end.
  const refocus = useRef<"up" | "down" | null>(null);

  useEffect(() => {
    const pressed = refocus.current;
    if (!pressed) return;
    refocus.current = null;
    const [wanted, other] = pressed === "up" ? [upRef, downRef] : [downRef, upRef];
    (wanted.current?.disabled ? other : wanted).current?.focus();
  });

  const move = (direction: "up" | "down") => {
    refocus.current = direction;
    (direction === "up" ? onMoveUp : onMoveDown)?.();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onSave({ name: trimmed, color, hubKey });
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
        <span className="text-[11px] text-white/60">Nom du domaine</span>
        <input
          autoFocus
          className="field"
          value={name}
          maxLength={40}
          placeholder="ex. Sportif"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {hubOptions.length > 1 && (
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-white/60">Centre</span>
          <select
            className="field py-1.5"
            value={hubKey}
            onChange={(event) => setHubKey(event.target.value)}
          >
            {hubOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Couleur du domaine">
        {DOMAIN_COLORS.map((swatch) => (
          <button
            key={swatch}
            type="button"
            role="radio"
            aria-checked={color === swatch}
            aria-label={`Couleur ${DOMAIN_COLOR_NAMES[swatch] ?? swatch}`}
            onClick={() => setColor(swatch)}
            className="h-5 w-5 rounded-full transition-transform hover:scale-110 motion-reduce:transition-none"
            style={{
              background: swatch,
              boxShadow: color === swatch ? `0 0 0 2px #04020b, 0 0 0 3.5px ${swatch}` : "none",
            }}
          />
        ))}
      </div>
      {movable && (
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-white/70">Ordre</span>
          <button
            ref={upRef}
            type="button"
            onClick={() => move("up")}
            disabled={!onMoveUp}
            aria-label="Monter le domaine"
            title="Monter le domaine"
            className="grid h-7 w-7 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <ArrowUpIcon width={14} height={14} />
          </button>
          <button
            ref={downRef}
            type="button"
            onClick={() => move("down")}
            disabled={!onMoveDown}
            aria-label="Descendre le domaine"
            title="Descendre le domaine"
            className="grid h-7 w-7 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <ArrowDownIcon width={14} height={14} />
          </button>
        </div>
      )}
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
              aria-label="Supprimer le domaine"
              title="Supprimer le domaine"
              className="ml-auto grid h-7 w-7 place-items-center rounded-full text-white/60 transition-colors hover:bg-rose-400/15 hover:text-rose-200"
            >
              <TrashIcon width={14} height={14} />
            </button>
          ))}
      </div>
      {confirming && (
        <p className="text-[11px] leading-snug text-rose-200/85">
          Les paliers de ce domaine seront supprimés aussi.
        </p>
      )}
    </form>
  );
}
