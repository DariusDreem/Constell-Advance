"use client";

import { select } from "d3-selection";
import "d3-transition"; // adds .transition() to selections, for the animated zoom
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior } from "d3-zoom";
import { motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { MinusIcon, PlusIcon, TargetIcon } from "@/components/icons";
import { useAnimationsStopped } from "@/components/motion/useAnimationsPaused";
import { describeStar } from "@/lib/constellation/describe";
import { LAYOUT, polar, wedgePath } from "@/lib/constellation/layout";
import { SECTOR_LABEL_OPACITY } from "@/lib/constellation/palette";
import {
  arrangeSky,
  domainAtSkyPoint,
  fixedPositions,
  layoutHubs,
  type Sky,
  type SkyHub,
} from "@/lib/constellation/sky";
import type { Domain, Hub, HubPlacement, Point, Star, StarStatus } from "@/lib/constellation/types";
import { StarNode } from "./StarNode";

/** Ask the sky to zoom on a centre (or on everything when hubId is null). */
export interface ZoomRequest {
  hubId: string | null;
  /** Changes on every request, so asking twice for the same centre works. */
  token: number;
}

interface ConstellationProps {
  hubs: Hub[];
  domains: Domain[];
  stars: Star[];
  statuses: Map<string, StarStatus>;
  selectedId: string | null;
  focusDomainId: string | null;
  onSelect: (id: string | null) => void;
  onFocusDomain: (id: string | null) => void;
  /** Content of the small window shown next to the selected star. */
  popover?: ReactNode;
  /** Double-click inside a domain's sector: create a milestone in that domain. */
  onCreateInDomain?: (domainId: string) => void;
  zoomRequest?: ZoomRequest | null;
  /** Click on a centre's core: zoom on that constellation. */
  onZoomHub?: (hubId: string) => void;
  /** Hand-made position of the main centre, or null. */
  mainPosition?: Point | null;
  /** True when centres can be dragged around the sky (positions migration run). */
  canMoveHubs?: boolean;
  /** A centre was dropped: where every visible centre now sits. */
  onPlaceHubs?: (placements: HubPlacement[]) => void;
}

/** A centre being dragged: the positions at the start and the live preview. */
interface HubDrag {
  hubId: string;
  pointerId: number;
  startX: number;
  startY: number;
  origin: Map<string, Point>;
  preview: Map<string, Point>;
  moved: boolean;
}

/** The pointer id given to a move made with the arrow keys. */
const KEYBOARD = -1;

/** How far one arrow key press moves a centre, in screen pixels. */
const KEY_STEP = 40;

const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** Below this many screen pixels, a press on a centre is a click (zoom), not a drag. */
const DRAG_THRESHOLD = 4;

/** Zoom level from which every star shows its name, not only the major ones. */
const LABEL_ZOOM = 1.15;
const FIT_MARGIN = 44;
const ZOOM_DURATION = 750;
const POPOVER_WIDTH = 320;
/** Minimum distance between the popover and the edges of the sky. */
const POPOVER_EDGE = 12;

type Bounds = Sky["bounds"];

const boundsOfHub = (hub: SkyHub): Bounds => ({
  minX: hub.x - hub.radius,
  minY: hub.y - hub.radius,
  maxX: hub.x + hub.radius,
  maxY: hub.y + hub.radius,
});

/**
 * The sky: one constellation per centre, each with a tinted sector per domain
 * and its stars placed by `computeLayout`, arranged by `arrangeSky`. Wheel to
 * zoom, drag to move, hover a sector to focus it, double-click inside one to
 * add a milestone there, click a centre to zoom on its constellation, drag a
 * centre (or move it with the arrow keys) to move its constellation.
 */
export function Constellation({
  hubs,
  domains,
  stars,
  statuses,
  selectedId,
  focusDomainId,
  onSelect,
  onFocusDomain,
  popover,
  onCreateInDomain,
  zoomRequest,
  onZoomHub,
  mainPosition = null,
  canMoveHubs = false,
  onPlaceHubs,
}: ConstellationProps) {
  // The shape of each constellation only changes with the data; their places
  // also change while a centre is dragged, so they are computed separately.
  const hubLayouts = useMemo(() => layoutHubs(hubs, domains, stars), [hubs, domains, stars]);
  const fixed = useMemo(() => fixedPositions(hubs, mainPosition), [hubs, mainPosition]);
  const [hubDrag, setHubDrag] = useState<HubDrag | null>(null);
  const justDragged = useRef(false);
  const sky = useMemo(
    () => arrangeSky(hubLayouts, hubDrag?.preview ?? fixed),
    [hubLayouts, fixed, hubDrag],
  );
  /** Saves where every centre ended up (pushed-aside neighbours included). */
  const placeAll = () => onPlaceHubs?.(sky.hubs.map((other) => ({ hubId: other.id, x: other.x, y: other.y })));
  const starOf = useMemo(() => new Map(stars.map((star) => [star.id, star])), [stars]);
  const domainOf = useMemo(() => new Map(domains.map((domain) => [domain.id, domain])), [domains]);
  // Sector tints are drawn relative to their own centre, out to its outer ring.
  const wedgeRadiusOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const hub of sky.hubs) {
      for (const id of hub.domainIds) map.set(id, hub.layout.outerRadius + 60);
    }
    return map;
  }, [sky]);

  const instructionsId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });
  const skyRef = useRef(sky);
  const [view, setView] = useState({ x: 0, y: 0, k: 1, ready: false });
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Reduced motion or paused animations. Read by the zoom callbacks; a ref, so
  // that a change of setting does not rebuild the zoom behaviour.
  const still = useAnimationsStopped();
  const stillRef = useRef(still);

  useEffect(() => {
    skyRef.current = sky;
  }, [sky]);

  useEffect(() => {
    stillRef.current = still;
  }, [still]);

  /** Frames the given part of the sky in the available space. */
  const fitTo = useCallback((bounds: Bounds, animate: boolean) => {
    const svg = svgRef.current;
    const behaviour = zoomRef.current;
    const { width, height } = sizeRef.current;
    if (!svg || !behaviour || !width || !height) return;
    const boxWidth = bounds.maxX - bounds.minX + 2 * FIT_MARGIN;
    const boxHeight = bounds.maxY - bounds.minY + 2 * FIT_MARGIN;
    const scale = Math.min(1.4, width / boxWidth, height / boxHeight);
    const centreX = (bounds.minX + bounds.maxX) / 2;
    const centreY = (bounds.minY + bounds.maxY) / 2;
    const target = zoomIdentity
      .translate(width / 2 - centreX * scale, height / 2 - centreY * scale)
      .scale(scale);
    // Without animations the sky jumps to its new framing instead of gliding to it.
    if (animate && !stillRef.current) {
      select(svg).transition().duration(ZOOM_DURATION).call(behaviour.transform, target);
    } else {
      select(svg).call(behaviour.transform, target);
    }
  }, []);

  const fitAll = useCallback(
    (animate: boolean) => fitTo(skyRef.current.bounds, animate),
    [fitTo],
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const selection = select(svg);
    const behaviour = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.08, 4])
      // A press on a movable centre drags that centre, not the whole sky.
      .filter((event: Event & { ctrlKey?: boolean; button?: number }) => {
        const target = event.target as Element | null;
        if (event.type !== "wheel" && target?.closest?.("[data-hub-handle]")) return false;
        return (!event.ctrlKey || event.type === "wheel") && !event.button;
      })
      .on("zoom", (event) => {
        const { x, y, k } = event.transform;
        setView({ x, y, k, ready: true });
      });
    selection.call(behaviour).on("dblclick.zoom", null);
    zoomRef.current = behaviour;

    // Keep the same point of the sky in the middle when the space changes
    // (window resize, sidebar opening or closing).
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const previous = sizeRef.current;
      sizeRef.current = { width, height };
      setSize({ width, height });
      if (!previous.width || !previous.height) {
        fitAll(false);
        return;
      }
      const current = zoomTransform(svg);
      selection.call(
        behaviour.transform,
        zoomIdentity
          .translate(current.x + (width - previous.width) / 2, current.y + (height - previous.height) / 2)
          .scale(current.k),
      );
    });
    observer.observe(svg);

    return () => {
      observer.disconnect();
      selection.interrupt();
      selection.on(".zoom", null);
      zoomRef.current = null;
    };
  }, [fitAll]);

  // Zoom on a centre (or the whole sky) when the sidebar asks for it.
  useEffect(() => {
    if (!zoomRequest) return;
    const hub = zoomRequest.hubId
      ? skyRef.current.hubs.find((candidate) => candidate.id === zoomRequest.hubId)
      : undefined;
    if (hub) fitTo(boundsOfHub(hub), true);
    else fitAll(true);
  }, [zoomRequest, fitTo, fitAll]);

  const zoomBy = (factor: number) => {
    const svg = svgRef.current;
    const behaviour = zoomRef.current;
    if (!svg || !behaviour) return;
    if (stillRef.current) select(svg).call(behaviour.scaleBy, factor);
    else select(svg).transition().duration(250).call(behaviour.scaleBy, factor);
  };

  /** Domain under the cursor, converting screen coordinates into sky coordinates. */
  const domainUnder = (event: PointerEvent<SVGSVGElement> | MouseEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left - view.x) / view.k;
    const y = (event.clientY - bounds.top - view.y) / view.k;
    return domainAtSkyPoint(sky, x, y);
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    onFocusDomain(domainUnder(event));
  };

  const handleDoubleClick = (event: MouseEvent<SVGSVGElement>) => {
    const domainId = domainUnder(event);
    if (domainId && onCreateInDomain) onCreateInDomain(domainId);
  };

  const isLit = (...ids: (string | null | undefined)[]) =>
    focusDomainId === null || ids.includes(focusDomainId);

  const showAllLabels = view.k >= LABEL_ZOOM;
  // Rounded so the stars only re-render when the label size really changes.
  const labelScale = Math.round(Math.min(2.2, Math.max(0.6, 1 / view.k)) * 10) / 10;
  const named = sky.hubs.length > 1;

  // The popover follows the selected star on screen: to its right when there is
  // room, otherwise to its left, and always inside the visible sky.
  const selectedPlace = selectedId ? sky.places.get(selectedId) : undefined;
  let popoverStyle: CSSProperties | null = null;
  if (popover && selectedPlace && view.ready && size.width > 0) {
    const anchorX = view.x + selectedPlace.x * view.k;
    const anchorY = view.y + selectedPlace.y * view.k;
    const width = Math.min(POPOVER_WIDTH, size.width - POPOVER_EDGE * 2);
    const gap = 26 * view.k + 14; // clears the star and its selection ring
    const onRight = anchorX + gap;
    const onLeft = anchorX - gap - width;
    const left =
      onRight + width <= size.width - POPOVER_EDGE
        ? onRight
        : onLeft >= POPOVER_EDGE
          ? onLeft
          : Math.max(POPOVER_EDGE, Math.min(size.width - width - POPOVER_EDGE, onRight));
    // Grows downwards from a star in the upper half, upwards from one in the lower half.
    const upper = anchorY <= size.height / 2;
    const offset = Math.max(POPOVER_EDGE, (upper ? anchorY : size.height - anchorY) - 44);
    popoverStyle = {
      left,
      width,
      maxHeight: size.height - offset - POPOVER_EDGE,
      ...(upper ? { top: offset } : { bottom: offset }),
    };
  }

  /** Opacity of a constellation line, from the status of the star it leads to. */
  const lineOpacity = (cross: boolean, status: StarStatus) =>
    cross
      ? status === "achieved"
        ? 0.85
        : 0.5
      : status === "achieved"
        ? 0.8
        : status === "available"
          ? 0.36
          : 0.15;

  return (
    <div className="absolute inset-0">
      <svg
        ref={svgRef}
        role="group"
        aria-label="Constellations de tes paliers"
        aria-describedby={instructionsId}
        className="h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => onFocusDomain(null)}
        onClick={() => onSelect(null)}
        onDoubleClick={handleDoubleClick}
      >
        <defs>
          <filter id="star-glow" x="-150%" y="-150%" width="400%" height="400%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="halo-white">
            <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="core-halo">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="0.25" stopColor="#d9ccff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#8b6cff" stopOpacity="0" />
          </radialGradient>
          {domains.map((domain) => (
            <radialGradient key={`halo-${domain.id}`} id={`halo-${domain.id}`}>
              <stop offset="0" stopColor={domain.color} stopOpacity="0.6" />
              <stop offset="1" stopColor={domain.color} stopOpacity="0" />
            </radialGradient>
          ))}
          {domains.map((domain) => (
            <radialGradient
              key={`sector-${domain.id}`}
              id={`sector-${domain.id}`}
              gradientUnits="userSpaceOnUse"
              cx="0"
              cy="0"
              r={wedgeRadiusOf.get(domain.id) ?? 1}
            >
              <stop offset="0" stopColor={domain.color} stopOpacity="0" />
              <stop offset="0.14" stopColor={domain.color} stopOpacity="0.07" />
              <stop offset="0.55" stopColor={domain.color} stopOpacity="0.15" />
              <stop offset="1" stopColor={domain.color} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>

        <g
          transform={`translate(${view.x},${view.y}) scale(${view.k})`}
          style={{ opacity: view.ready ? 1 : 0, transition: "opacity 0.9s ease" }}
        >
          {/* Backgrounds of every constellation: sector tints, borders, rings. */}
          {sky.hubs.map((hub) => {
            const { layout } = hub;
            const wedgeRadius = layout.outerRadius + 60;
            return (
              <g key={`back-${hub.id}`} transform={`translate(${hub.x},${hub.y})`}>
                {layout.sectors.map((sector) => (
                  <path
                    key={sector.domainId}
                    d={wedgePath(sector.startAngle, sector.endAngle, wedgeRadius)}
                    fill={`url(#sector-${sector.domainId})`}
                    className="fade"
                    style={{
                      opacity:
                        focusDomainId === null ? 0.75 : focusDomainId === sector.domainId ? 1 : 0.5,
                    }}
                  />
                ))}
                {layout.sectors.length > 1 &&
                  layout.sectors.map((sector) => {
                    const from = polar(sector.startAngle, LAYOUT.coreRadius + 16);
                    const to = polar(sector.startAngle, layout.outerRadius - 12);
                    return (
                      <line
                        key={sector.domainId}
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke="#fff"
                        strokeOpacity="0.06"
                      />
                    );
                  })}
                {layout.ringRadii.map((radius, index) => (
                  <circle
                    key={index}
                    r={radius}
                    fill="none"
                    stroke="#fff"
                    strokeOpacity="0.05"
                    strokeDasharray="2 10"
                  />
                ))}
              </g>
            );
          })}

          {/* Threads between centres, behind the constellations' own lines. */}
          {sky.threads.map((thread) => {
            const target = starOf.get(thread.toId);
            const source = starOf.get(thread.fromId);
            if (!target || !source) return null;
            const status = statuses.get(thread.toId) ?? "locked";
            const opacity = lineOpacity(true, status);
            const lit = isLit(target.domainId, target.secondaryDomainId, source.domainId);
            return (
              <path
                key={thread.id}
                d={thread.path}
                fill="none"
                stroke={domainOf.get(source.domainId)?.color ?? "#fff"}
                strokeWidth={status === "achieved" ? 1.6 : 1.1}
                strokeLinecap="round"
                className="thread fade"
                style={{ opacity: lit ? opacity : opacity * 0.55 }}
              />
            );
          })}

          {/* Lines, centres, domain names and stars of every constellation. */}
          {sky.hubs.map((hub) => {
            const { layout } = hub;
            return (
              <g key={`front-${hub.id}`} transform={`translate(${hub.x},${hub.y})`}>
                {layout.links.map((link) => {
                  const target = starOf.get(link.toId);
                  if (!target) return null;
                  const source = link.fromId ? starOf.get(link.fromId) : null;
                  const status = statuses.get(link.toId) ?? "locked";
                  const lit = isLit(target.domainId, target.secondaryDomainId, source?.domainId);
                  const cross = link.kind === "cross";
                  const colorId = cross && source ? source.domainId : target.domainId;
                  const color = domainOf.get(colorId)?.color ?? "#fff";
                  const opacity = lineOpacity(cross, status);
                  return (
                    <path
                      key={link.id}
                      d={link.path}
                      fill="none"
                      stroke={cross || status === "achieved" ? color : "#fff"}
                      strokeWidth={status === "achieved" ? 1.6 : 1.1}
                      strokeLinecap="round"
                      strokeDasharray={!cross && status === "locked" ? "2 7" : undefined}
                      className={cross ? "thread fade" : "fade"}
                      style={{ opacity: lit ? opacity : opacity * 0.55 }}
                    />
                  );
                })}

                {/* The centre. With several constellations, it carries its name, zooms on
                    click and, once positions can be saved, can be dragged elsewhere. */}
                <g
                  data-hub-handle={named && canMoveHubs ? "" : undefined}
                  className={
                    named
                      ? canMoveHubs
                        ? hubDrag?.hubId === hub.id && hubDrag.moved
                          ? "hub-handle cursor-grabbing"
                          : "hub-handle cursor-grab"
                        : "hub-handle cursor-pointer"
                      : undefined
                  }
                  role={named ? "button" : undefined}
                  tabIndex={named ? 0 : undefined}
                  aria-label={
                    named
                      ? canMoveHubs
                        ? `Centre ${hub.name} : Entrée pour zoomer, flèches ou glisser pour déplacer`
                        : `Centre ${hub.name} : zoomer dessus`
                      : undefined
                  }
                  onPointerDown={(event) => {
                    if (!named || !canMoveHubs || event.button !== 0) return;
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    // Every visible centre is frozen where it is, so that only this one moves.
                    const origin = new Map(sky.hubs.map((other) => [other.id, { x: other.x, y: other.y }]));
                    setHubDrag({
                      hubId: hub.id,
                      pointerId: event.pointerId,
                      startX: event.clientX,
                      startY: event.clientY,
                      origin,
                      preview: origin,
                      moved: false,
                    });
                  }}
                  onPointerMove={(event) => {
                    if (!hubDrag || hubDrag.pointerId !== event.pointerId) return;
                    const screenDx = event.clientX - hubDrag.startX;
                    const screenDy = event.clientY - hubDrag.startY;
                    if (!hubDrag.moved && Math.hypot(screenDx, screenDy) < DRAG_THRESHOLD) return;
                    const start = hubDrag.origin.get(hubDrag.hubId) as Point;
                    const preview = new Map(hubDrag.origin);
                    preview.set(hubDrag.hubId, {
                      x: start.x + screenDx / view.k,
                      y: start.y + screenDy / view.k,
                    });
                    setHubDrag({ ...hubDrag, moved: true, preview });
                  }}
                  onPointerUp={(event) => {
                    if (!hubDrag || hubDrag.pointerId !== event.pointerId) return;
                    if (hubDrag.moved) {
                      justDragged.current = true;
                      placeAll();
                    }
                    setHubDrag(null);
                  }}
                  onPointerCancel={() => setHubDrag(null)}
                  onClick={(event) => {
                    if (!named) return;
                    event.stopPropagation();
                    if (justDragged.current) {
                      justDragged.current = false;
                      return;
                    }
                    onZoomHub?.(hub.id);
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (named && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      onZoomHub?.(hub.id);
                    }
                    // The arrow keys move the centre, the keyboard alternative to
                    // dragging it (WCAG 2.1.1). Held down, they keep moving it.
                    const arrow = ARROWS[event.key];
                    if (!named || !canMoveHubs || !arrow) return;
                    event.preventDefault();
                    const ongoing = hubDrag?.pointerId === KEYBOARD && hubDrag.hubId === hub.id ? hubDrag : null;
                    const origin =
                      ongoing?.origin ?? new Map(sky.hubs.map((other) => [other.id, { x: other.x, y: other.y }]));
                    const preview = new Map(ongoing?.preview ?? origin);
                    const at = preview.get(hub.id) as Point;
                    preview.set(hub.id, { x: at.x + (arrow.x * KEY_STEP) / view.k, y: at.y + (arrow.y * KEY_STEP) / view.k });
                    setHubDrag({ hubId: hub.id, pointerId: KEYBOARD, startX: 0, startY: 0, origin, preview, moved: true });
                  }}
                  onKeyUp={(event) => {
                    // Saved once the key is released, not at every repeat.
                    if (!ARROWS[event.key] || hubDrag?.pointerId !== KEYBOARD) return;
                    placeAll();
                    setHubDrag(null);
                  }}
                  onBlur={() => {
                    if (hubDrag?.pointerId !== KEYBOARD) return;
                    placeAll();
                    setHubDrag(null);
                  }}
                >
                  <circle r={LAYOUT.coreRadius * 2.3} fill="url(#core-halo)" opacity="0.55" />
                  <circle
                    r={LAYOUT.coreRadius}
                    fill="none"
                    stroke="#fff"
                    strokeOpacity="0.14"
                    strokeDasharray="1 6"
                    className="spin-slow"
                  />
                  <circle r={LAYOUT.coreRadius * 0.34} fill="#fff" filter="url(#star-glow)" />
                  {named && (
                    <circle
                      className="focus-ring"
                      r={LAYOUT.coreRadius + 8}
                      fill="none"
                      stroke="#c4b5fd"
                      strokeWidth="2.5"
                    />
                  )}
                  {/* Name of the constellation, like a title above it (clear of every star). */}
                  {named && (
                    <text
                      y={-(layout.outerRadius + 60 + 8 * labelScale)}
                      textAnchor="middle"
                      fontSize={17 * labelScale}
                      fontWeight="600"
                      letterSpacing="0.28em"
                      fill="#fff"
                      fillOpacity="0.9"
                      className="font-display uppercase"
                      style={{ filter: "drop-shadow(0 0 6px rgba(196,165,255,0.55))" }}
                    >
                      {hub.name}
                    </text>
                  )}
                </g>

                {layout.sectors.map((sector) => {
                  const domain = domainOf.get(sector.domainId);
                  if (!domain) return null;
                  const at = polar(sector.midAngle, layout.outerRadius - 30);
                  return (
                    <text
                      key={sector.domainId}
                      x={at.x}
                      y={at.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={13 * labelScale}
                      fontWeight="600"
                      letterSpacing="0.2em"
                      fill={domain.color}
                      pointerEvents="none"
                      className="fade font-display uppercase"
                      style={{
                        opacity:
                          focusDomainId === null || focusDomainId === domain.id
                            ? SECTOR_LABEL_OPACITY.rest
                            : SECTOR_LABEL_OPACITY.dimmed,
                      }}
                    >
                      {domain.name}
                    </text>
                  );
                })}

                {layout.nodes.map((node) => {
                  const star = starOf.get(node.starId);
                  if (!star) return null;
                  return (
                    <StarNode
                      key={node.starId}
                      node={node}
                      star={star}
                      status={statuses.get(node.starId) ?? "locked"}
                      color={domainOf.get(node.domainId)?.color ?? "#fff"}
                      secondaryColor={
                        node.secondaryDomainId
                          ? (domainOf.get(node.secondaryDomainId)?.color ?? null)
                          : null
                      }
                      selected={selectedId === node.starId}
                      details={describeStar(star, domains, stars)}
                      dimmed={!isLit(node.domainId, node.secondaryDomainId)}
                      showLabel={star.tier === "major" || showAllLabels}
                      labelScale={labelScale}
                      onSelect={onSelect}
                    />
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>

      <p id={instructionsId} className="sr-only">
        Tab passe d&apos;une étoile à l&apos;autre, Entrée ouvre un palier. La vue en liste donne les
        mêmes informations.
      </p>

      {popoverStyle && (
        <motion.div
          key={selectedId}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="absolute z-20 flex flex-col"
          style={popoverStyle}
        >
          {popover}
        </motion.div>
      )}

      <div className="glass absolute bottom-4 left-4 flex overflow-hidden rounded-full">
        <ControlButton label="Zoomer" onClick={() => zoomBy(1.35)}>
          <PlusIcon />
        </ControlButton>
        <ControlButton label="Dézoomer" onClick={() => zoomBy(1 / 1.35)}>
          <MinusIcon />
        </ControlButton>
        <ControlButton label="Recentrer sur tout le ciel" onClick={() => fitAll(true)}>
          <TargetIcon />
        </ControlButton>
      </div>
    </div>
  );
}

function ControlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center text-white/70 transition-colors hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  );
}
