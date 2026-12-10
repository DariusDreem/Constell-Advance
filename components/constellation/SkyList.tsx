"use client";

import { useMemo, type ReactNode } from "react";
import { PlusIcon } from "@/components/icons";
import { describeGoal, listSky, STATUS_LABEL } from "@/lib/constellation/describe";
import type { Domain, Hub, Star, StarStatus } from "@/lib/constellation/types";

/** "1 palier", "2 paliers": French agreement of a counted word. */
const counted = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

/** Id of the list's heading: the skip link « Aller à la liste des paliers » focuses it. */
export const SKY_LIST_HEADING_ID = "liste-paliers-titre";

interface SkyListProps {
  hubs: Hub[];
  domains: Domain[];
  stars: Star[];
  statuses: Map<string, StarStatus>;
  selectedId: string | null;
  /** Opens a star's details (or closes them with null). */
  onSelect: (id: string | null) => void;
  onCreateInDomain: (domainId: string) => void;
  /** Details of the selected star, shown right under it. */
  panel?: ReactNode;
}

/**
 * The sky as a list (RGAA 1.x, WCAG 1.1.1 and 1.3.1): the same stars, statuses,
 * domains, centres and prerequisites as the drawing, as headings, lists and
 * buttons that a keyboard or a screen reader goes through in order. Opening a
 * star shows its details right under it, with the same actions as in the sky.
 */
export function SkyList({
  hubs,
  domains,
  stars,
  statuses,
  selectedId,
  onSelect,
  onCreateInDomain,
  panel,
}: SkyListProps) {
  const groups = useMemo(() => listSky(hubs, domains, stars), [hubs, domains, stars]);
  const titleOf = useMemo(() => new Map(stars.map((star) => [star.id, star.title])), [stars]);
  const domainOf = useMemo(() => new Map(domains.map((domain) => [domain.id, domain])), [domains]);
  const named = hubs.length > 0;
  const DomainHeading = named ? "h4" : "h3";
  const count = (status: StarStatus) => stars.filter((star) => statuses.get(star.id) === status).length;

  return (
    <section
      id="liste-paliers"
      aria-labelledby={SKY_LIST_HEADING_ID}
      className="scroll-thin absolute inset-0 overflow-y-auto px-4 pt-20 pb-10"
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h2 id={SKY_LIST_HEADING_ID} tabIndex={-1} className="font-display text-xl font-semibold text-white">
            Liste des paliers
          </h2>
          <p className="text-sm text-white/70">
            {stars.length === 0
              ? "Aucun palier pour l'instant."
              : `${counted(count("achieved"), "atteint")}, ${counted(count("available"), "accessible")}, ${counted(count("locked"), "verrouillé")}, sur ${counted(stars.length, "palier")}.`}
          </p>
        </header>

        {groups.length === 0 && (
          <p className="text-sm text-white/70">
            Ton ciel est encore vide : crée ton premier domaine dans le panneau de gauche.
          </p>
        )}

        {groups.map((group) => (
          <section key={group.id} aria-labelledby={named ? `liste-centre-${group.id}` : undefined} className="flex flex-col gap-4">
            {named && (
              <h3 id={`liste-centre-${group.id}`} className="font-display text-sm font-semibold tracking-[0.18em] text-white/80 uppercase">
                Centre {group.name}
              </h3>
            )}
            {group.domains.map(({ domain, stars: listed }) => {
              const done = listed.filter((star) => star.achievedAt !== null).length;
              const headingId = `liste-domaine-${domain.id}`;
              return (
                <section key={domain.id} aria-labelledby={headingId} className="glass flex flex-col gap-2 rounded-2xl p-4">
                  <div className="flex items-center gap-3">
                    <DomainHeading id={headingId} className="flex min-w-0 flex-1 items-center gap-2 font-display text-base font-semibold text-white">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: domain.color, boxShadow: `0 0 8px ${domain.color}` }}
                      />
                      <span className="truncate">{domain.name}</span>
                    </DomainHeading>
                    <span className="text-xs text-white/70 tabular-nums">
                      {done} sur {counted(listed.length, "palier")} atteint{done > 1 ? "s" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCreateInDomain(domain.id)}
                      aria-label={`Ajouter un palier à ${domain.name}`}
                      title="Ajouter un palier"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <PlusIcon width={14} height={14} />
                    </button>
                  </div>

                  {listed.length === 0 ? (
                    <p className="text-sm text-white/70">Aucun palier dans ce domaine.</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {listed.map((star) => {
                        const status = statuses.get(star.id) ?? "locked";
                        const open = star.id === selectedId;
                        const goal = describeGoal(star);
                        const secondary = star.secondaryDomainId ? domainOf.get(star.secondaryDomainId) : undefined;
                        const after = star.prerequisiteIds
                          .map((id) => titleOf.get(id))
                          .filter((title): title is string => Boolean(title));
                        const detailsId = `liste-details-${star.id}`;
                        const panelId = `liste-fenetre-${star.id}`;
                        return (
                          <li key={star.id} className="flex flex-col gap-2">
                            <button
                              type="button"
                              data-star-id={star.id}
                              aria-label={`${star.title}, ${STATUS_LABEL[status]}`}
                              aria-expanded={open}
                              aria-controls={open ? panelId : undefined}
                              aria-describedby={detailsId}
                              onClick={() => onSelect(open ? null : star.id)}
                              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-white/[0.06] ${
                                open ? "bg-white/[0.08]" : ""
                              }`}
                            >
                              <StatusMark status={status} color={domain.color} major={star.tier === "major"} />
                              <span className="min-w-0 flex-1">
                                <span className={`block truncate text-sm ${status === "locked" ? "text-white/75" : "text-white"} ${star.tier === "major" ? "font-semibold" : ""}`}>
                                  {star.title}
                                </span>
                              </span>
                              {/* The space keeps « titre statut » apart in the text, as the name says it (WCAG 2.5.3). */}{" "}
                              <span className="shrink-0 text-xs text-white/70">{STATUS_LABEL[status]}</span>
                            </button>
                            <p id={detailsId} className="-mt-1 pl-10 text-xs leading-relaxed text-white/70">
                              {[
                                star.tier === "major" ? "Palier majeur" : "Palier",
                                secondary ? `aussi dans ${secondary.name}` : null,
                                goal,
                                after.length > 0 ? `après ${after.join(", ")}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                            {open && panel && (
                              <div id={panelId} className="pl-2">
                                {panel}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </section>
        ))}
      </div>
    </section>
  );
}

/** The star as drawn in the sky, in small: bright when achieved, outlined when available, grey when locked. */
function StatusMark({ status, color, major }: { status: StarStatus; color: string; major: boolean }) {
  const size = major ? "h-3 w-3" : "h-2.5 w-2.5";
  const style =
    status === "achieved"
      ? { background: "#fff", boxShadow: `0 0 8px ${color}` }
      : status === "available"
        ? { border: "1.5px solid rgb(255 255 255 / 0.8)" }
        : { background: "#8f8aa8" };
  return <span aria-hidden className={`${size} ml-0.5 shrink-0 rounded-full`} style={style} />;
}
