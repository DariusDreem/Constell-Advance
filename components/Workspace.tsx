"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Constellation, type ZoomRequest } from "@/components/constellation/Constellation";
import { SKY_LIST_HEADING_ID, SkyList } from "@/components/constellation/SkyList";
import { StarForm, type StarFormRequest } from "@/components/constellation/StarForm";
import { StarPanel } from "@/components/constellation/StarPanel";
import { CloseIcon, PlusIcon } from "@/components/icons";
import { AnimationToggle } from "@/components/motion/AnimationToggle";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { useSkyView } from "@/components/useSkyView";
import { arrangeDomains, deleteDomain, saveDomain } from "@/lib/actions/domains";
import { deleteHub, placeHubs, resetHubPlacement, saveHub } from "@/lib/actions/hubs";
import { deleteStar, saveStar } from "@/lib/actions/stars";
import type { ActionResult } from "@/lib/actions/types";
import type { DomainPlacement } from "@/lib/constellation/arrange";
import { describeChange } from "@/lib/constellation/describe";
import { applyProgress, computeStatuses } from "@/lib/constellation/status";
import { MAIN_HUB_ID } from "@/lib/constellation/sky";
import type { Domain, Hub, HubPlacement, Star } from "@/lib/constellation/types";
import type { ConstellationData } from "@/lib/data";

/**
 * The whole screen: sidebar, constellation (or its list view), detail panel and forms.
 * Changes are applied to the screen at once; when signed in they are then
 * saved through Server Actions, and undone on screen if saving fails.
 * In demo mode nothing leaves the browser.
 */
export function Workspace({
  mode,
  user,
  hubs: initialHubs,
  hubsEnabled,
  positionsEnabled,
  mainPosition: initialMainPosition,
  domains: initialDomains,
  stars: initialStars,
  loadError,
}: ConstellationData) {
  const live = mode === "live";
  const router = useRouter();
  const [hubs, setHubs] = useState(initialHubs);
  const [mainPosition, setMainPosition] = useState(initialMainPosition);
  const [domains, setDomains] = useState(initialDomains);
  const [stars, setStars] = useState(initialStars);
  // When the server sends fresh data (after a refresh), it replaces the local copy.
  const [source, setSource] = useState({
    hubs: initialHubs,
    mainPosition: initialMainPosition,
    domains: initialDomains,
    stars: initialStars,
  });
  if (
    source.hubs !== initialHubs ||
    source.mainPosition !== initialMainPosition ||
    source.domains !== initialDomains ||
    source.stars !== initialStars
  ) {
    setSource({
      hubs: initialHubs,
      mainPosition: initialMainPosition,
      domains: initialDomains,
      stars: initialStars,
    });
    setHubs(initialHubs);
    setMainPosition(initialMainPosition);
    setDomains(initialDomains);
    setStars(initialStars);
  }
  const placedByHand = mainPosition !== null || hubs.some((hub) => typeof hub.x === "number");
  const [zoomRequest, setZoomRequest] = useState<ZoomRequest | null>(null);
  const zoomOnHub = useCallback(
    (hubId: string) => setZoomRequest((previous) => ({ hubId, token: (previous?.token ?? 0) + 1 })),
    [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusDomainId, setFocusDomainId] = useState<string | null>(null);
  const [form, setForm] = useState<StarFormRequest | null>(null);
  const [error, setError] = useState<string | null>(loadError);
  // Read by screen readers after each change to a star (role="status" below).
  const [announcement, setAnnouncement] = useState("");
  const [view, setView] = useSkyView();
  // Bumped by the skip link « Aller à la liste des paliers »: focuses the list's heading.
  const [listFocus, setListFocus] = useState(0);

  useEffect(() => {
    if (listFocus > 0) document.getElementById(SKY_LIST_HEADING_ID)?.focus();
  }, [listFocus]);

  const statuses = useMemo(() => computeStatuses(stars), [stars]);
  const selected = stars.find((star) => star.id === selectedId) ?? null;
  const closePanel = useCallback(() => setSelectedId(null), []);

  const persist = useCallback(
    async (action: () => Promise<ActionResult>, undo: () => void) => {
      if (!live) return;
      let failure: string | null = null;
      try {
        const result = await action();
        if (!result.ok) failure = result.error;
      } catch {
        failure = "Connexion perdue : la modification n'a pas été enregistrée.";
      }
      if (failure === null) return;
      // Undo at once for immediate feedback, then reload the real state from the
      // server: the undo alone could erase another change made in the meantime,
      // or miss part of a save that failed half-way.
      undo();
      setError(failure);
      router.refresh();
    },
    [live, router],
  );

  const commitStar = useCallback(
    (star: Star) => {
      const before = stars;
      const after = stars.some((other) => other.id === star.id)
        ? stars.map((other) => (other.id === star.id ? star : other))
        : [...stars, star];
      setStars(after);
      setAnnouncement(describeChange(before, after, star.id));
      void persist(
        () => saveStar(star),
        () => setStars(before),
      );
    },
    [stars, persist],
  );

  const removeStar = (id: string) => {
    const before = stars;
    const after = stars
      .filter((star) => star.id !== id)
      .map((star) =>
        star.prerequisiteIds.includes(id)
          ? { ...star, prerequisiteIds: star.prerequisiteIds.filter((other) => other !== id) }
          : star,
      );
    setStars(after);
    setAnnouncement(describeChange(before, after, id));
    setSelectedId(null);
    void persist(
      () => deleteStar(id),
      () => setStars(before),
    );
  };

  const submitForm = (star: Star) => {
    // A numeric goal already at its target counts as reached, unless the star is locked.
    const locked = star.prerequisiteIds.some(
      (id) => stars.find((other) => other.id === id)?.achievedAt === null,
    );
    const next =
      star.targetValue !== null
        ? applyProgress(star, star.currentValue ?? 0, locked, new Date().toISOString())
        : star;
    commitStar(next);
    setForm(null);
    setSelectedId(next.id);
  };

  const commitDomain = (domain: Domain) => {
    const before = domains;
    setDomains(
      domains.some((other) => other.id === domain.id)
        ? domains.map((other) => (other.id === domain.id ? domain : other))
        : [...domains, domain],
    );
    // Without the hubs migration the database has no centre column: leave it out.
    const payload = hubsEnabled ? domain : { ...domain, hubId: undefined };
    void persist(
      () => saveDomain(payload),
      () => setDomains(before),
    );
  };

  const commitHub = (hub: Hub) => {
    const before = hubs;
    setHubs(
      hubs.some((other) => other.id === hub.id)
        ? hubs.map((other) => (other.id === hub.id ? hub : other))
        : [...hubs, hub],
    );
    void persist(
      () => saveHub(hub),
      () => setHubs(before),
    );
  };

  /** A centre was dragged: every visible centre keeps the place it now has. */
  const placeCentres = (placements: HubPlacement[]) => {
    const before = { hubs, mainPosition };
    const placementOf = new Map(placements.map((placement) => [placement.hubId, placement]));
    setHubs(
      hubs.map((hub) => {
        const placement = placementOf.get(hub.id);
        return placement ? { ...hub, x: placement.x, y: placement.y } : hub;
      }),
    );
    const main = placementOf.get(MAIN_HUB_ID);
    if (main) setMainPosition({ x: main.x, y: main.y });
    void persist(
      () => placeHubs(placements),
      () => {
        setHubs(before.hubs);
        setMainPosition(before.mainPosition);
      },
    );
  };

  /** Back to the automatic arrangement: every hand-made position is forgotten. */
  const resetPlacement = () => {
    const before = { hubs, mainPosition };
    setHubs(hubs.map((hub) => ({ ...hub, x: null, y: null })));
    setMainPosition(null);
    setZoomRequest((previous) => ({ hubId: null, token: (previous?.token ?? 0) + 1 }));
    void persist(
      () => resetHubPlacement(),
      () => {
        setHubs(before.hubs);
        setMainPosition(before.mainPosition);
      },
    );
  };

  /** Deletes a centre: its domains go back around the main centre, nothing else is lost. */
  const removeHub = (id: string) => {
    const beforeHubs = hubs;
    const beforeDomains = domains;
    setHubs(hubs.filter((hub) => hub.id !== id));
    setDomains(domains.map((domain) => (domain.hubId === id ? { ...domain, hubId: null } : domain)));
    void persist(
      () => deleteHub(id),
      () => {
        setHubs(beforeHubs);
        setDomains(beforeDomains);
      },
    );
  };

  const removeDomain = (id: string) => {
    const beforeDomains = domains;
    const beforeStars = stars;
    const removed = new Set(stars.filter((star) => star.domainId === id).map((star) => star.id));
    setDomains(domains.filter((domain) => domain.id !== id));
    setStars(
      stars
        .filter((star) => !removed.has(star.id))
        .map((star) => ({
          ...star,
          secondaryDomainId: star.secondaryDomainId === id ? null : star.secondaryDomainId,
          prerequisiteIds: star.prerequisiteIds.filter((other) => !removed.has(other)),
        })),
    );
    if (selectedId && removed.has(selectedId)) setSelectedId(null);
    setFocusDomainId(null);
    void persist(
      () => deleteDomain(id),
      () => {
        setDomains(beforeDomains);
        setStars(beforeStars);
      },
    );
  };

  /**
   * While a domain is dragged in the sidebar: its new order and, when it crosses
   * into another centre, its new centre. The sky follows live.
   */
  const arrange = (placements: DomainPlacement[]) => {
    const placementOf = new Map(placements.map((placement) => [placement.id, placement]));
    setDomains(
      domains.map((domain) => {
        const placement = placementOf.get(domain.id);
        return placement
          ? { ...domain, hubId: placement.hubId, position: placement.position }
          : domain;
      }),
    );
  };

  const commitArrangement = (placements: DomainPlacement[]) => {
    // Without the hubs migration the database has no centre column: leave it out.
    const payload = hubsEnabled
      ? placements
      : placements.map(({ id, position }) => ({ id, position }));
    void persist(
      () => arrangeDomains(payload),
      () => setError("Le nouvel ordre des domaines n'a pas été enregistré."),
    );
  };

  const createInDomain = (domainId: string) => {
    setSelectedId(null);
    setForm({ domainId });
  };

  const starPanel = selected && (
    <StarPanel
      key={selected.id}
      star={selected}
      status={statuses.get(selected.id) ?? "locked"}
      domains={domains}
      stars={stars}
      statuses={statuses}
      inline={view === "list"}
      onClose={closePanel}
      onSelect={setSelectedId}
      onToggleAchieved={() => {
        if (statuses.get(selected.id) === "locked") return;
        // A star that other achieved stars build on cannot be un-validated.
        const blocksDependents =
          selected.achievedAt !== null &&
          stars.some((other) => other.achievedAt !== null && other.prerequisiteIds.includes(selected.id));
        if (blocksDependents) return;
        commitStar({
          ...selected,
          achievedAt: selected.achievedAt === null ? new Date().toISOString() : null,
        });
      }}
      onProgress={(value) =>
        commitStar(
          applyProgress(selected, value, statuses.get(selected.id) === "locked", new Date().toISOString()),
        )
      }
      onEdit={() => setForm({ star: selected })}
      onAddAfter={() => setForm({ domainId: selected.domainId, prerequisiteIds: [selected.id] })}
      onDelete={() => removeStar(selected.id)}
    />
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <a
        href={`#${SKY_LIST_HEADING_ID}`}
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          setView("list");
          setListFocus((count) => count + 1);
        }}
      >
        Aller à la liste des paliers
      </a>
      <Sidebar
        hubs={hubs}
        hubsEnabled={hubsEnabled}
        domains={domains}
        stars={stars}
        user={user}
        focusDomainId={focusDomainId}
        onFocusDomain={setFocusDomainId}
        onSaveDomain={commitDomain}
        onDeleteDomain={removeDomain}
        onArrange={arrange}
        onArrangeCommit={commitArrangement}
        onSaveHub={commitHub}
        onDeleteHub={removeHub}
        onZoomHub={zoomOnHub}
        canResetPlacement={placedByHand}
        onResetPlacement={resetPlacement}
      />

      <main id="contenu" tabIndex={-1} className="relative flex min-w-0 flex-1 flex-col">
        <h1 className="sr-only">Ton ciel de paliers</h1>
        {/* The toolbar comes first, so that the keyboard reaches it right after
            the skip link. It stays in the flow, drawn over the sky (which fills
            <main>) and above the list: on a narrow screen it wraps onto several
            lines, and the list starts below it instead of under it (RGAA 10.11).
            Each group keeps its natural width, capped at the toolbar's, so a
            group that no longer fits moves to the next line. */}
        <div className="pointer-events-none relative z-10 flex shrink-0 flex-wrap items-start justify-between gap-3 p-4">
          {!live && (
            <p className="glass pointer-events-auto flex max-w-full shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl px-4 py-2 text-xs text-white/75">
              <span className="font-medium text-white">Ciel de démonstration</span>
              <span>Explore librement : rien n&apos;est enregistré.</span>
              <Link href="/register" className="link font-medium text-violet-200">
                Créer mon ciel
              </Link>
            </p>
          )}
          <div className="pointer-events-auto ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
            <ViewSwitch view={view} onChange={setView} />
            <AnimationToggle />
            <button
              type="button"
              disabled={domains.length === 0}
              onClick={() => setForm({})}
              className="btn btn-primary"
            >
              <PlusIcon width={14} height={14} />
              Nouveau palier
            </button>
          </div>
        </div>

        {view === "sky" ? (
          <>
            <Constellation
              hubs={hubs}
              zoomRequest={zoomRequest}
              onZoomHub={zoomOnHub}
              mainPosition={mainPosition}
              canMoveHubs={positionsEnabled}
              onPlaceHubs={placeCentres}
              domains={domains}
              stars={stars}
              statuses={statuses}
              selectedId={selectedId}
              focusDomainId={focusDomainId}
              onSelect={setSelectedId}
              onFocusDomain={setFocusDomainId}
              onCreateInDomain={createInDomain}
              popover={starPanel}
            />

            {domains.length === 0 && (
              <EmptyHint title="Ton ciel est encore vide">
                Crée ton premier domaine dans le panneau de gauche : chaque domaine devient une branche de la
                constellation.
              </EmptyHint>
            )}
            {domains.length > 0 && stars.length === 0 && (
              <EmptyHint title="Allume ta première étoile">
                Ajoute un palier avec le bouton « Nouveau palier ». Les suivants viendront s&apos;y accrocher.
              </EmptyHint>
            )}

            <Legend />
          </>
        ) : (
          <SkyList
            hubs={hubs}
            domains={domains}
            stars={stars}
            statuses={statuses}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onCreateInDomain={createInDomain}
            panel={starPanel}
          />
        )}

        {form && (
          <StarForm
            key={form.star?.id ?? "new"}
            request={form}
            domains={domains}
            stars={stars}
            onSubmit={submitForm}
            onCancel={() => setForm(null)}
          />
        )}

        <p role="status" className="sr-only">
          {announcement}
        </p>

        {error && (
          <div
            role="alert"
            className="glass absolute bottom-4 left-1/2 z-50 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border-rose-300/30 py-2 pr-2 pl-4 text-sm text-rose-100"
          >
            {error}
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Fermer le message"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-white/10"
            >
              <CloseIcon width={14} height={14} />
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

/** Chooses between the drawing of the sky and its list: two toggle buttons, the active one pressed. */
function ViewSwitch({ view, onChange }: { view: "sky" | "list"; onChange: (view: "sky" | "list") => void }) {
  const options = [
    ["sky", "Ciel"],
    ["list", "Liste"],
  ] as const;
  return (
    <div role="group" aria-label="Affichage du ciel" className="glass flex h-9 items-center rounded-full p-0.5">
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={`h-8 rounded-full px-3.5 text-xs font-medium transition-colors ${
            view === value ? "bg-white text-[#0b0618]" : "text-white/75 hover:bg-white/10 hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function EmptyHint({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
      <div className="max-w-sm translate-y-28 text-center">
        <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/60">{children}</p>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="glass pointer-events-none absolute bottom-4 left-[8.75rem] flex min-h-9 max-w-[calc(100%-9.75rem)] flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-4 py-2 text-[11px] text-white/65">
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-white shadow-[0_0_8px_#fff]" />
        Atteinte
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full border-[1.5px] border-white/75" />
        Accessible
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-[#716d8a]" />
        Verrouillée
      </li>
    </ul>
  );
}
