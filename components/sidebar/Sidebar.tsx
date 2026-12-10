"use client";

import { Reorder } from "motion/react";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { ArrangeIcon, PencilIcon, PlusIcon } from "@/components/icons";
import { Logo, LogoMark } from "@/components/Logo";
import { HUB_TOKEN, hubToken, placementsFromOrder, type DomainPlacement } from "@/lib/constellation/arrange";
import { DOMAIN_COLORS } from "@/lib/constellation/palette";
import { hubIdOf, MAIN_HUB_ID, MAIN_HUB_NAME } from "@/lib/constellation/sky";
import type { AccountUser, Domain, Hub, Star } from "@/lib/constellation/types";
import { AccountSection } from "./AccountSection";
import { CollapseToggle } from "./CollapseToggle";
import { DomainEditor, type HubOption } from "./DomainEditor";
import { HubEditor } from "./HubEditor";
import { useSidebarCollapsed } from "./useSidebarCollapsed";

interface SidebarProps {
  hubs: Hub[];
  /** False until the hubs migration has been run: no centre can be created. */
  hubsEnabled: boolean;
  domains: Domain[];
  stars: Star[];
  user: AccountUser | null;
  focusDomainId: string | null;
  onFocusDomain: (id: string | null) => void;
  onSaveDomain: (domain: Domain) => void;
  onDeleteDomain: (id: string) => void;
  /** Called while dragging, with where every domain now sits (centre and order). */
  onArrange: (placements: DomainPlacement[]) => void;
  /** Called when the drag ends, to store the arrangement. */
  onArrangeCommit: (placements: DomainPlacement[]) => void;
  onSaveHub: (hub: Hub) => void;
  onDeleteHub: (id: string) => void;
  /** Zoom on a centre's constellation. */
  onZoomHub: (hubId: string) => void;
  /** True once a centre has been moved by hand. */
  canResetPlacement: boolean;
  /** Back to the automatic arrangement of the centres. */
  onResetPlacement: () => void;
}

interface Group {
  id: string;
  name: string;
  hub: Hub | null;
  domains: Domain[];
}

/**
 * Left panel, about one seventh of the screen: logo top-left, black-hole
 * switch top-right, domains grouped by centre in the middle, account
 * bottom-left. Collapsed, it becomes a thin bar of icons.
 */
export function Sidebar({
  hubs,
  hubsEnabled,
  domains,
  stars,
  user,
  focusDomainId,
  onFocusDomain,
  onSaveDomain,
  onDeleteDomain,
  onArrange,
  onArrangeCommit,
  onSaveHub,
  onDeleteHub,
  onZoomHub,
  canResetPlacement,
  onResetPlacement,
}: SidebarProps) {
  const [collapsed, toggle] = useSidebarCollapsed();
  // What is being edited: a domain id, a hub id, "new-domain:<group>" or "new-hub".
  const [editing, setEditing] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const star of stars) {
      const count = map.get(star.domainId) ?? { done: 0, total: 0 };
      count.total += 1;
      if (star.achievedAt !== null) count.done += 1;
      map.set(star.domainId, count);
    }
    return map;
  }, [stars]);

  // Domains grouped by centre, in the same order as in the sky. The main centre
  // stays listed even when empty (the sky hides it then), so domains can be
  // dragged back into it.
  const groups = useMemo<Group[]>(() => {
    const hubIds = new Set(hubs.map((hub) => hub.id));
    const sortedHubs = [...hubs].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const all: Group[] = [
      { id: MAIN_HUB_ID, name: MAIN_HUB_NAME, hub: null, domains: [] },
      ...sortedHubs.map((hub) => ({ id: hub.id, name: hub.name, hub, domains: [] as Domain[] })),
    ];
    const byId = new Map(all.map((group) => [group.id, group]));
    for (const domain of domains) byId.get(hubIdOf(domain, hubIds))?.domains.push(domain);
    for (const group of all) group.domains.sort((a, b) => a.position - b.position);
    return all;
  }, [hubs, domains]);

  const grouped = hubs.length > 0;
  const hubOptions: HubOption[] = [
    { id: MAIN_HUB_ID, name: MAIN_HUB_NAME },
    ...groups.filter((group) => group.hub).map((group) => ({ id: group.id, name: group.name })),
  ];
  const nextPosition = domains.reduce((max, domain) => Math.max(max, domain.position), -1) + 1;
  const nextHubPosition = hubs.reduce((max, hub) => Math.max(max, hub.position), -1) + 1;
  const hubIdFromKey = (key: string) => (key === MAIN_HUB_ID || key === "" ? null : key);

  const groupCount = (group: Group) =>
    group.domains.reduce(
      (sum, domain) => {
        const count = counts.get(domain.id);
        return { done: sum.done + (count?.done ?? 0), total: sum.total + (count?.total ?? 0) };
      },
      { done: 0, total: 0 },
    );

  // One single list for every centre: the centres' headers and their domains, in
  // order. Dragging a domain below another centre's header moves it to that centre.
  const tokens = grouped
    ? groups.flatMap((group) => [hubToken(group.id), ...group.domains.map((domain) => domain.id)])
    : (groups[0]?.domains.map((domain) => domain.id) ?? []);
  const arrangeFrom = (order: string[]) => placementsFromOrder(order);

  /** Where a domain could move one step up or down, within its centre; null at the ends. */
  const neighbourOrder = (domainId: string, step: -1 | 1): string[] | null => {
    const from = tokens.indexOf(domainId);
    const to = from + step;
    if (from < 0 || to < 0 || to >= tokens.length || tokens[to].startsWith(HUB_TOKEN)) return null;
    const order = [...tokens];
    [order[from], order[to]] = [order[to], order[from]];
    return order;
  };

  /** Reorders without dragging: shown at once in the sky, then saved. */
  const moveTo = (order: string[]) => {
    const placements = arrangeFrom(order);
    onArrange(placements);
    onArrangeCommit(placements);
  };

  /** A domain row: draggable, or the domain's editor while it is being edited. */
  const renderDomainItem = (domain: Domain, group: Group) => {
    const isEditing = editing === domain.id;
    const upOrder = isEditing ? neighbourOrder(domain.id, -1) : null;
    const downOrder = isEditing ? neighbourOrder(domain.id, 1) : null;
    return (
      <Reorder.Item
        key={domain.id}
        value={domain.id}
        dragListener={!isEditing}
        onDragEnd={() => onArrangeCommit(arrangeFrom(tokens))}
        className={grouped ? "ml-2.5 border-l border-white/[0.08] pl-1.5" : undefined}
      >
        {isEditing ? (
          <div className="py-1">
            <DomainEditor
              initialName={domain.name}
              initialColor={domain.color}
              hubOptions={hubsEnabled ? hubOptions : []}
              initialHubId={group.id}
              onCancel={() => setEditing(null)}
              onSave={({ name, color, hubKey }) => {
                onSaveDomain({ ...domain, name, color, hubId: hubIdFromKey(hubKey) });
                setEditing(null);
              }}
              onDelete={() => {
                onDeleteDomain(domain.id);
                setEditing(null);
              }}
              movable
              onMoveUp={upOrder ? () => moveTo(upOrder) : undefined}
              onMoveDown={downOrder ? () => moveTo(downOrder) : undefined}
            />
          </div>
        ) : (
          <div
            onPointerEnter={() => onFocusDomain(domain.id)}
            onPointerLeave={() => onFocusDomain(null)}
            className="group flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors select-none hover:bg-white/[0.06] active:cursor-grabbing"
            style={{
              background: focusDomainId === domain.id ? "rgb(255 255 255 / 0.06)" : undefined,
            }}
          >
            <DomainDot color={domain.color} />
            <span className="min-w-0 flex-1 truncate text-white/90">{domain.name}</span>
            <span className="text-[11px] text-white/60 tabular-nums">
              {counts.get(domain.id)?.done ?? 0}/{counts.get(domain.id)?.total ?? 0}
            </span>
            <button
              type="button"
              onClick={() => setEditing(domain.id)}
              onPointerDown={(event) => event.stopPropagation()}
              aria-label={`Modifier ${domain.name}`}
              title="Modifier, ou changer d'ordre"
              className="reveal-on-hover grid h-5 w-5 place-items-center rounded-full text-white/70 hover:text-white"
            >
              <PencilIcon width={13} height={13} />
            </button>
          </div>
        )}
      </Reorder.Item>
    );
  };

  const renderNewDomain = (group: Group) =>
    editing === `new-domain:${group.id}` ? (
      <div className="py-1">
        <DomainEditor
          initialColor={DOMAIN_COLORS[domains.length % DOMAIN_COLORS.length]}
          hubOptions={hubsEnabled ? hubOptions : []}
          initialHubId={group.id}
          onCancel={() => setEditing(null)}
          onSave={({ name, color, hubKey }) => {
            onSaveDomain({
              id: crypto.randomUUID(),
              position: nextPosition,
              name,
              color,
              hubId: hubIdFromKey(hubKey),
            });
            setEditing(null);
          }}
        />
      </div>
    ) : null;

  const newHubEditor =
    editing === "new-hub" ? (
      <div className="py-1">
        <HubEditor
          onCancel={() => setEditing(null)}
          onSave={(name) => {
            onSaveHub({ id: crypto.randomUUID(), name, position: nextHubPosition });
            setEditing(null);
          }}
        />
      </div>
    ) : null;

  return (
    <div className="sidebar-slot relative z-30 h-full shrink-0">
      <aside
        data-collapsed={collapsed}
        className="sidebar glass flex h-full flex-col overflow-hidden border-y-0 border-l-0"
      >
        <header className="relative shrink-0">
          <div className="flex h-[60px] items-center pr-[3.75rem] pl-3">
            {!collapsed && (
              <Link href="/" aria-label="Constellation, accueil" className="min-w-0">
                <Logo />
              </Link>
            )}
          </div>
          {/* Pinned 14px from the top and right edges: the switch never changes height,
              and ends up centred in the 64px bar once the panel is collapsed. */}
          <div className="absolute top-3 right-3.5">
            <CollapseToggle collapsed={collapsed} onToggle={toggle} />
          </div>
          {collapsed && (
            <Link href="/" aria-label="Constellation, accueil" className="flex justify-center pb-2">
              <LogoMark />
            </Link>
          )}
        </header>

        <nav
          aria-label={grouped ? "Centres et domaines" : "Domaines"}
          className="scroll-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2"
        >
          {collapsed ? (
            <ul className="flex flex-col items-center gap-1 pt-2">
              {groups
                .filter((group) => group.domains.length > 0)
                .map((group, index) => (
                <Fragment key={group.id}>
                  {grouped && index > 0 && (
                    <li aria-hidden className="my-1 h-px w-6 bg-white/10" />
                  )}
                  {group.domains.map((domain) => (
                    <li key={domain.id}>
                      <button
                        type="button"
                        title={grouped ? `${domain.name} · ${group.name}` : domain.name}
                        aria-label={domain.name}
                        onClick={() => grouped && onZoomHub(group.id)}
                        onPointerEnter={() => onFocusDomain(domain.id)}
                        onPointerLeave={() => onFocusDomain(null)}
                        onFocus={() => onFocusDomain(domain.id)}
                        onBlur={() => onFocusDomain(null)}
                        className="grid h-8 w-8 place-items-center rounded-full transition-colors hover:bg-white/[0.07]"
                        style={{
                          background: focusDomainId === domain.id ? "rgb(255 255 255 / 0.07)" : undefined,
                        }}
                      >
                        <DomainDot color={domain.color} />
                      </button>
                    </li>
                  ))}
                </Fragment>
              ))}
            </ul>
          ) : grouped ? (
            <>
              <div className="flex items-center justify-between px-2 pt-2 pb-1">
                <h2 className="text-[11px] font-medium tracking-[0.18em] text-white/40 uppercase">
                  Centres
                </h2>
                <div className="flex items-center gap-0.5">
                  {canResetPlacement && (
                    <button
                      type="button"
                      onClick={onResetPlacement}
                      aria-label="Ranger automatiquement les centres"
                      title="Ranger automatiquement les centres"
                      className="grid h-6 w-6 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <ArrangeIcon width={13} height={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditing("new-hub")}
                    aria-label="Ajouter un centre"
                    title="Ajouter un centre"
                    className="grid h-6 w-6 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <PlusIcon width={14} height={14} />
                  </button>
                </div>
              </div>
              {newHubEditor}

              <Reorder.Group
                as="ul"
                axis="y"
                values={tokens}
                onReorder={(order) => onArrange(arrangeFrom(order))}
                className="flex flex-col gap-0.5"
              >
                {groups.flatMap((group, index) => {
                  const total = groupCount(group);
                  const header = (
                    <Reorder.Item
                      key={hubToken(group.id)}
                      value={hubToken(group.id)}
                      dragListener={false}
                      aria-label={`Centre ${group.name}`}
                      className={index > 0 ? "mt-2.5" : undefined}
                    >
                      {group.hub && editing === group.id ? (
                        <div className="py-1">
                          <HubEditor
                            initialName={group.name}
                            onCancel={() => setEditing(null)}
                            onSave={(name) => {
                              onSaveHub({ ...(group.hub as Hub), name });
                              setEditing(null);
                            }}
                            onDelete={() => {
                              onDeleteHub(group.id);
                              setEditing(null);
                            }}
                          />
                        </div>
                      ) : (
                        <div className="group flex items-center gap-1.5 rounded-lg py-1 pr-1 pl-2">
                          <button
                            type="button"
                            onClick={() => onZoomHub(group.id)}
                            title={`Zoomer sur ${group.name}`}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <HubMark />
                            <span className="font-display truncate text-[13px] font-semibold tracking-wide text-white">
                              {group.name}
                            </span>
                          </button>
                          <span className="text-[11px] text-white/60 tabular-nums">
                            {total.done}/{total.total}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditing(`new-domain:${group.id}`)}
                            aria-label={`Ajouter un domaine à ${group.name}`}
                            title="Ajouter un domaine"
                            className="reveal-on-hover grid h-5 w-5 place-items-center rounded-full text-white/70 hover:text-white"
                          >
                            <PlusIcon width={13} height={13} />
                          </button>
                          {group.hub && (
                            <button
                              type="button"
                              onClick={() => setEditing(group.id)}
                              aria-label={`Modifier le centre ${group.name}`}
                              title="Renommer ou supprimer"
                              className="reveal-on-hover grid h-5 w-5 place-items-center rounded-full text-white/70 hover:text-white"
                            >
                              <PencilIcon width={13} height={13} />
                            </button>
                          )}
                        </div>
                      )}
                      {renderNewDomain(group)}
                      {group.domains.length === 0 && editing !== `new-domain:${group.id}` && (
                        <button
                          type="button"
                          onClick={() => setEditing(`new-domain:${group.id}`)}
                          className="ml-2.5 border-l border-dashed border-white/[0.12] px-3 py-1.5 text-left text-xs text-white/40 hover:text-white/75"
                        >
                          Glisse un domaine ici, ou ajoutes-en un
                        </button>
                      )}
                    </Reorder.Item>
                  );
                  return [header, ...group.domains.map((domain) => renderDomainItem(domain, group))];
                })}
              </Reorder.Group>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between px-2 pt-2 pb-1">
                <h2 className="text-[11px] font-medium tracking-[0.18em] text-white/40 uppercase">
                  Domaines
                </h2>
                <button
                  type="button"
                  onClick={() => setEditing(`new-domain:${MAIN_HUB_ID}`)}
                  aria-label="Ajouter un domaine"
                  title="Ajouter un domaine"
                  className="grid h-6 w-6 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <PlusIcon width={14} height={14} />
                </button>
              </div>

              {groups[0] && (
                <>
                  <Reorder.Group
                    as="ul"
                    axis="y"
                    values={tokens}
                    onReorder={(order) => onArrange(arrangeFrom(order))}
                    className="flex flex-col gap-0.5"
                  >
                    {groups[0].domains.map((domain) => renderDomainItem(domain, groups[0]))}
                  </Reorder.Group>
                  {renderNewDomain(groups[0])}
                </>
              )}

              {domains.length === 0 && editing !== `new-domain:${MAIN_HUB_ID}` && (
                <p className="px-2 py-2 text-xs leading-relaxed text-white/45">
                  Aucun domaine pour l&apos;instant. Ajoute le premier avec le bouton +.
                </p>
              )}

              {hubsEnabled ? (
                <div className="mt-3 border-t border-white/[0.07] pt-2">
                  {newHubEditor ?? (
                    <button
                      type="button"
                      onClick={() => setEditing("new-hub")}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-white/50 transition-colors hover:bg-white/[0.05] hover:text-white/80"
                    >
                      <PlusIcon width={13} height={13} />
                      Nouveau centre
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-3 border-t border-white/[0.07] px-2 pt-2 text-[11px] leading-relaxed text-white/35">
                  Pour créer d&apos;autres centres, exécute la migration{" "}
                  <code className="text-white/50">0002_hubs.sql</code> dans Supabase.
                </p>
              )}
            </>
          )}
        </nav>

        <AccountSection user={user} collapsed={collapsed} />
      </aside>
    </div>
  );
}

function DomainDot({ color }: { color: string }) {
  return (
    <span
      className="h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ background: color, boxShadow: `0 0 8px ${color}` }}
    />
  );
}

/** Small glowing core, the mark of a centre. */
function HubMark() {
  return (
    <span className="relative grid h-3.5 w-3.5 shrink-0 place-items-center">
      <span className="absolute inset-0 rounded-full border border-dashed border-white/30" />
      <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_6px_#fff]" />
    </span>
  );
}
