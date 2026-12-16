import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Constellation } from "../../components/constellation/Constellation";
import { computeSky, MAIN_HUB_ID, type Sky } from "../../lib/constellation/sky";
import { computeStatuses } from "../../lib/constellation/status";
import type { Hub, HubPlacement, Point } from "../../lib/constellation/types";
import { resizeObserved, setReducedMotion } from "../helpers/browser";
import { DOMAIN_CREATIF, DOMAIN_SPORT, HUB_ALICE, STAR_10KM, STAR_5KM } from "../helpers/sky-fixtures";
import { CREATIF, CROQUIS, DOMAINS, FIVE_KM, SEMI, SPORT, STARS, TEN_KM } from "../helpers/sky-model";

/*
 * components/constellation/Constellation.tsx: the sky, an SVG zoomed and moved
 * with d3-zoom. Its geometry comes from lib/constellation/sky.ts (tested on its
 * own): the expected positions are computed with the same functions.
 *
 * jsdom does no layout: tests/helpers/browser.ts gives the sky the size the
 * test chooses (fake ResizeObserver). d3 transitions run on real animation
 * frames, so animated zooms are awaited with waitFor.
 *
 * Clicks inside the sky use fireEvent.click: d3-zoom reads `event.view` on
 * every mousedown, which browsers always set and user-event leaves empty.
 * The keyboard and the buttons outside the sky use user-event.
 */

type Props = Parameters<typeof Constellation>[0];

const WIDTH = 1000;
const HEIGHT = 800;
const FIT_MARGIN = 44;
const ZOOM_STEP = 1.35;
const SLOW = { timeout: 3000 };

const HUB: Hub = { id: HUB_ALICE, name: "Vie pro", position: 0 };
/** Two centres: "Créatif" lives in "Vie pro", and its star needs the 10 km of the main centre. */
const TWO_CENTRES = {
  hubs: [HUB],
  domains: [SPORT, { ...CREATIF, hubId: HUB_ALICE }],
  stars: [FIVE_KM, TEN_KM, SEMI, { ...CROQUIS, prerequisiteIds: [STAR_10KM] }],
};

function renderSky(props: Partial<Props> = {}) {
  const stars = props.stars ?? STARS;
  const handlers = {
    onSelect: vi.fn<(id: string | null) => void>(),
    onFocusDomain: vi.fn<(id: string | null) => void>(),
    onCreateInDomain: vi.fn<(domainId: string) => void>(),
    onZoomHub: vi.fn<(hubId: string) => void>(),
    onPlaceHubs: vi.fn<(placements: HubPlacement[]) => void>(),
  };
  const all: Props = {
    hubs: [],
    domains: DOMAINS,
    stars,
    statuses: computeStatuses(stars),
    selectedId: null,
    focusDomainId: null,
    ...handlers,
    ...props,
  };
  const { rerender } = render(<Constellation {...all} />);
  return {
    ...handlers,
    sky: computeSky(all.hubs, all.domains, all.stars, all.mainPosition ?? null),
    update: (next: Partial<Props>) => rerender(<Constellation {...all} {...next} />),
  };
}

/** The browser lays the page out: the sky gets its size. */
const measure = (width = WIDTH, height = HEIGHT) => act(() => resizeObserved(width, height));

const skyElement = () => screen.getByRole("group", { name: "Constellations de tes paliers" });
const viewLayer = () => skyElement().querySelector(":scope > g") as SVGGElement;

function parseTranslate(element: Element): Point {
  const [, x, y] = /translate\(([^,]+),([^)]+)\)/.exec(element.getAttribute("transform") ?? "") ?? [];
  return { x: Number(x), y: Number(y) };
}

/** Current pan and zoom of the sky, read from the SVG transform. */
function view() {
  const transform = viewLayer().getAttribute("transform") ?? "";
  const k = Number(/scale\(([^)]+)\)/.exec(transform)?.[1]);
  return { ...parseTranslate(viewLayer()), k };
}

/** The pan and zoom that frame the given part of the sky (same rule as the component). */
function framing(bounds: Sky["bounds"], width = WIDTH, height = HEIGHT) {
  const k = Math.min(
    1.4,
    width / (bounds.maxX - bounds.minX + 2 * FIT_MARGIN),
    height / (bounds.maxY - bounds.minY + 2 * FIT_MARGIN),
  );
  return {
    x: width / 2 - ((bounds.minX + bounds.maxX) / 2) * k,
    y: height / 2 - ((bounds.minY + bounds.maxY) / 2) * k,
    k,
  };
}

function expectView(expected: { x: number; y: number; k: number }) {
  const current = view();
  expect(current.k).toBeCloseTo(expected.k, 4);
  expect(current.x).toBeCloseTo(expected.x, 2);
  expect(current.y).toBeCloseTo(expected.y, 2);
}

/** Screen coordinates of a point of the sky, with the current pan and zoom. */
function onScreen(point: Point) {
  const { x, y, k } = view();
  return { clientX: x + point.x * k, clientY: y + point.y * k };
}

const starButton = (name: RegExp | string) => screen.getByRole("button", { name });
const hubHandle = (name: string) => screen.getByRole("button", { name: new RegExp(`^Centre ${name} :`) });
const hubCentre = (name: string) => parseTranslate(hubHandle(name).parentElement as Element);

describe("Constellation", () => {
  describe("rendu", () => {
    it("nomme le ciel et présente chaque palier comme un bouton avec son statut", () => {
      // Act
      renderSky();

      // Assert
      expect(skyElement()).toBeInTheDocument();
      expect(starButton("5 km, Atteinte")).toBeInTheDocument();
      expect(starButton("10 km, Accessible")).toBeInTheDocument();
      expect(starButton("Semi-marathon, Verrouillée")).toBeInTheDocument();
      expect(starButton("Premier croquis, Accessible")).toBeInTheDocument();
    });

    it("écrit le nom de chaque domaine dans son secteur", () => {
      // Act
      renderSky();

      // Assert
      const names = [...skyElement().querySelectorAll("text")].map((text) => text.textContent);
      expect(names).toEqual(expect.arrayContaining(["Sport", "Créatif"]));
    });

    it("reste invisible tant que sa taille n'est pas connue, puis cadre tout le ciel", () => {
      // Arrange
      const { sky } = renderSky();
      expect(viewLayer()).toHaveStyle({ opacity: "0" });

      // Act
      measure();

      // Assert
      expect(viewLayer()).toHaveStyle({ opacity: "1" });
      expectView(framing(sky.bounds));
    });

    it("ne zoome jamais au-delà de ×1,4 pour cadrer un petit ciel", () => {
      // Arrange
      renderSky({ domains: [SPORT], stars: [FIVE_KM] });

      // Act
      measure(4000, 3000);

      // Assert
      expect(view().k).toBe(1.4);
    });

    it("garde le même point au centre quand la place disponible change", () => {
      // Arrange
      renderSky();
      measure();
      const before = view();

      // Act
      measure(WIDTH + 200, HEIGHT - 100);

      // Assert
      expectView({ x: before.x + 100, y: before.y - 50, k: before.k });
    });
  });

  describe("zoom", () => {
    it("zoome et dézoome avec les boutons", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSky();
      measure();
      const start = view();

      // Act & Assert
      await user.click(screen.getByRole("button", { name: "Zoomer" }));
      await waitFor(() => expect(view().k).toBeCloseTo(start.k * ZOOM_STEP, 4), SLOW);
      await user.click(screen.getByRole("button", { name: "Dézoomer" }));
      await waitFor(() => expect(view().k).toBeCloseTo(start.k, 4), SLOW);
    });

    it("recentre tout le ciel avec le bouton dédié", async () => {
      // Arrange
      const user = userEvent.setup();
      const { sky } = renderSky();
      measure();
      await user.click(screen.getByRole("button", { name: "Zoomer" }));
      await waitFor(() => expect(view().k).toBeGreaterThan(framing(sky.bounds).k), SLOW);

      // Act
      await user.click(screen.getByRole("button", { name: "Recentrer sur tout le ciel" }));

      // Assert
      await waitFor(() => expectView(framing(sky.bounds)), SLOW);
    });

    it("affiche le nom de chaque palier une fois assez zoomé, celui des paliers majeurs toujours", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSky();
      measure();
      const start = view().k;
      expect(start * ZOOM_STEP ** 2).toBeGreaterThanOrEqual(1.15);
      const labelOf = (name: string) => starButton(name).querySelector("text");
      expect(labelOf("Semi-marathon, Verrouillée")).not.toBeNull();
      expect(labelOf("10 km, Accessible")).toBeNull();

      // Act
      await user.click(screen.getByRole("button", { name: "Zoomer" }));
      await waitFor(() => expect(view().k).toBeCloseTo(start * ZOOM_STEP, 4), SLOW);
      await user.click(screen.getByRole("button", { name: "Zoomer" }));
      await waitFor(() => expect(view().k).toBeCloseTo(start * ZOOM_STEP ** 2, 4), SLOW);

      // Assert
      expect(labelOf("10 km, Accessible")).not.toBeNull();
    });
  });

  describe("mouvement réduit", () => {
    it("zoome et dézoome d'un coup, sans glisser", async () => {
      // Arrange
      setReducedMotion(true);
      const user = userEvent.setup();
      renderSky();
      measure();
      const start = view().k;

      // Act & Assert: no waiting, the new zoom is there at once.
      await user.click(screen.getByRole("button", { name: "Zoomer" }));
      expect(view().k).toBeCloseTo(start * ZOOM_STEP, 4);
      await user.click(screen.getByRole("button", { name: "Dézoomer" }));
      expect(view().k).toBeCloseTo(start, 4);
    });

    it("recentre et cadre un centre d'un coup", async () => {
      // Arrange
      setReducedMotion(true);
      const user = userEvent.setup();
      const { sky, update } = renderSky(TWO_CENTRES);
      measure();
      const pro = sky.hubs.find((hub) => hub.id === HUB_ALICE) as Sky["hubs"][number];

      // Act & Assert
      update({ zoomRequest: { hubId: HUB_ALICE, token: 1 } });
      expectView(
        framing({ minX: pro.x - pro.radius, minY: pro.y - pro.radius, maxX: pro.x + pro.radius, maxY: pro.y + pro.radius }),
      );
      await user.click(screen.getByRole("button", { name: "Recentrer sur tout le ciel" }));
      expectView(framing(sky.bounds));
    });

    it("suit le réglage s'il est activé pendant la visite", async () => {
      // Arrange
      const user = userEvent.setup();
      renderSky();
      measure();
      const start = view().k;

      // Act
      act(() => setReducedMotion(true));
      await user.click(screen.getByRole("button", { name: "Zoomer" }));

      // Assert
      expect(view().k).toBeCloseTo(start * ZOOM_STEP, 4);
    });

    it("zoome d'un coup quand le visiteur a mis les animations en pause", async () => {
      // Arrange
      window.localStorage.setItem("constellation:animations", "paused");
      const user = userEvent.setup();
      renderSky();
      measure();
      const start = view().k;

      // Act
      await user.click(screen.getByRole("button", { name: "Zoomer" }));

      // Assert
      expect(view().k).toBeCloseTo(start * ZOOM_STEP, 4);
    });
  });

  describe("sélection", () => {
    it("sélectionne un palier d'un clic et désélectionne d'un clic dans le vide", () => {
      // Arrange
      const { onSelect } = renderSky();
      measure();

      // Act
      fireEvent.click(starButton("10 km, Accessible"));
      fireEvent.click(skyElement());

      // Assert
      expect(onSelect.mock.calls).toEqual([[STAR_10KM], [null]]);
    });

    it("sélectionne un palier au clavier", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect } = renderSky();

      // Act
      starButton("5 km, Atteinte").focus();
      await user.keyboard("{Enter}");

      // Assert
      expect(onSelect).toHaveBeenCalledWith(STAR_5KM);
      expect(starButton("5 km, Atteinte")).toHaveAttribute("aria-pressed", "false");
    });

    it("marque le palier sélectionné", () => {
      // Act
      renderSky({ selectedId: STAR_10KM });

      // Assert
      expect(starButton("10 km, Accessible")).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("domaine sous le pointeur", () => {
    it("met en avant le domaine survolé, puis plus rien quand le pointeur quitte le ciel", () => {
      // Arrange
      const { onFocusDomain, sky } = renderSky();
      measure();
      const croquis = sky.places.get(CROQUIS.id) as Point;

      // Act
      fireEvent.pointerMove(skyElement(), onScreen(croquis));
      fireEvent.pointerLeave(skyElement());

      // Assert
      expect(onFocusDomain.mock.calls).toEqual([[DOMAIN_CREATIF], [null]]);
    });

    it("ne met aucun domaine en avant hors des constellations", () => {
      // Arrange
      const { onFocusDomain } = renderSky();
      measure();

      // Act
      fireEvent.pointerMove(skyElement(), { clientX: -5000, clientY: -5000 });

      // Assert
      expect(onFocusDomain).toHaveBeenCalledWith(null);
    });

    it("propose de créer un palier dans le domaine double-cliqué", () => {
      // Arrange
      const { onCreateInDomain, sky } = renderSky();
      measure();
      const fiveKm = sky.places.get(STAR_5KM) as Point;

      // Act
      fireEvent.doubleClick(skyElement(), onScreen(fiveKm));
      fireEvent.doubleClick(skyElement(), { clientX: -5000, clientY: -5000 });

      // Assert
      expect(onCreateInDomain).toHaveBeenCalledOnce();
      expect(onCreateInDomain).toHaveBeenCalledWith(DOMAIN_SPORT);
    });

    it("atténue les paliers des autres domaines quand un domaine est mis en avant", () => {
      // Act
      renderSky({ focusDomainId: DOMAIN_SPORT });

      // Assert
      expect(starButton("Premier croquis, Accessible")).toHaveStyle({ opacity: "0.5" });
      expect(starButton("10 km, Accessible")).toHaveStyle({ opacity: "1" });
    });
  });

  describe("fenêtre du palier sélectionné", () => {
    const POPOVER = <p>Détails du palier</p>;
    const popoverBox = () => screen.getByText("Détails du palier").parentElement as HTMLElement;
    // Lengths read back from the style are rounded: browsers, and jsdom from 31,
    // write them with 6 significant digits (604.8199999999999px reads 604.82px).
    // A sum of them is checked to 0.01 px, under the 1/64 px Chrome lays out on.
    const ROUNDING = 0.01;

    it("n'apparaît qu'une fois le ciel mesuré", () => {
      // Arrange
      renderSky({ selectedId: STAR_10KM, popover: POPOVER });
      expect(screen.queryByText("Détails du palier")).not.toBeInTheDocument();

      // Act
      measure();

      // Assert
      expect(screen.getByText("Détails du palier")).toBeInTheDocument();
    });

    it("n'apparaît pas sans palier sélectionné", () => {
      // Act
      renderSky({ popover: POPOVER });
      measure();

      // Assert
      expect(screen.queryByText("Détails du palier")).not.toBeInTheDocument();
    });

    it.each([
      [WIDTH, HEIGHT],
      [420, 600],
    ])("reste entière dans un ciel de %i × %i, à côté de chaque palier", (width, height) => {
      // Arrange
      const { update } = renderSky({ popover: POPOVER });
      measure(width, height);

      for (const star of STARS) {
        // Act
        update({ selectedId: star.id });

        // Assert
        const style = popoverBox().style;
        const left = parseFloat(style.left);
        const boxWidth = parseFloat(style.width);
        expect(boxWidth).toBeLessThanOrEqual(320);
        expect(left).toBeGreaterThanOrEqual(12);
        expect(left + boxWidth).toBeLessThanOrEqual(width - 12 + ROUNDING);
        const offset = parseFloat(style.top || style.bottom);
        expect(offset).toBeGreaterThanOrEqual(12);
        expect(parseFloat(style.maxHeight)).toBeLessThanOrEqual(height - offset - 12 + ROUNDING);
      }
    });
  });

  describe("plusieurs centres", () => {
    it("dessine une constellation nommée par centre, qui zoome au clic ou au clavier", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onZoomHub, onSelect } = renderSky(TWO_CENTRES);
      measure();

      // Act
      fireEvent.click(hubHandle("Principal"));
      hubHandle("Vie pro").focus();
      await user.keyboard("{Enter}");

      // Assert
      expect(hubHandle("Vie pro")).toHaveAccessibleName("Centre Vie pro : zoomer dessus");
      expect(hubHandle("Vie pro").querySelector(":scope > .focus-ring")).not.toBeNull();
      expect(onZoomHub.mock.calls).toEqual([[MAIN_HUB_ID], [HUB_ALICE]]);
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("n'a pas de centre cliquable quand il n'y a qu'une constellation", () => {
      // Act
      renderSky();

      // Assert
      expect(screen.queryByRole("button", { name: /^Centre / })).not.toBeInTheDocument();
    });

    it("relie par un fil un prérequis situé dans un autre centre", () => {
      // Act
      const { sky } = renderSky(TWO_CENTRES);

      // Assert
      expect(sky.threads).toHaveLength(1);
      const paths = [...skyElement().querySelectorAll("path.thread")].map((path) => path.getAttribute("d"));
      expect(paths).toContain(sky.threads[0].path);
    });

    it("zoome sur le centre demandé par la barre latérale, puis sur tout le ciel", async () => {
      // Arrange
      const { sky, update } = renderSky(TWO_CENTRES);
      measure();
      const pro = sky.hubs.find((hub) => hub.id === HUB_ALICE) as Sky["hubs"][number];
      const proBounds = {
        minX: pro.x - pro.radius,
        minY: pro.y - pro.radius,
        maxX: pro.x + pro.radius,
        maxY: pro.y + pro.radius,
      };

      // Act & Assert
      update({ zoomRequest: { hubId: HUB_ALICE, token: 1 } });
      await waitFor(() => expectView(framing(proBounds)), SLOW);
      update({ zoomRequest: { hubId: null, token: 2 } });
      await waitFor(() => expectView(framing(sky.bounds)), SLOW);
    });

    it("place le centre principal là où il a été posé", () => {
      // Act
      renderSky({ ...TWO_CENTRES, mainPosition: { x: -900, y: 120 } });

      // Assert
      expect(hubCentre("Principal")).toEqual({ x: -900, y: 120 });
    });
  });

  describe("déplacement des centres", () => {
    // The mouse's pointer id, in browsers as in jsdom. From 31.1, jsdom models
    // that one mouse and, as the specification requires, setPointerCapture()
    // throws NotFoundError for any other id: a pointer that is not active.
    const MOUSE = 1;

    function startDrag(name: string, button = 0) {
      fireEvent.pointerDown(hubHandle(name), { button, pointerId: MOUSE, clientX: 300, clientY: 300 });
    }
    const moveTo = (name: string, clientX: number, clientY = 300) =>
      fireEvent.pointerMove(hubHandle(name), { pointerId: MOUSE, clientX, clientY });

    it("indique qu'un centre se déplace aux flèches ou en le glissant", () => {
      // Act
      renderSky({ ...TWO_CENTRES, canMoveHubs: true });

      // Assert
      expect(hubHandle("Vie pro")).toHaveAccessibleName(
        "Centre Vie pro : Entrée pour zoomer, flèches ou glisser pour déplacer",
      );
    });

    it("déplace le centre avec les flèches, et l'enregistre une fois la touche relâchée", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onPlaceHubs, onZoomHub } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      const { k } = view();
      const main = hubCentre("Principal");
      const pro = hubCentre("Vie pro");
      hubHandle("Vie pro").focus();

      // Act: held down, then released.
      await user.keyboard("{ArrowRight>2}");

      // Assert: it follows each repeat, nothing is saved yet.
      expect(hubCentre("Vie pro").x).toBeCloseTo(pro.x + 80 / k, 1);
      expect(onPlaceHubs).not.toHaveBeenCalled();

      // Act
      await user.keyboard("{/ArrowRight}{ArrowDown}");

      // Assert: one save per release, every centre included. The test does not
      // give the saved places back to the sky, so the second press starts again
      // from the first place.
      expect(onPlaceHubs).toHaveBeenCalledTimes(2);
      const [[afterRight], [afterDown]] = onPlaceHubs.mock.calls;
      expect(afterRight[0]).toEqual({ hubId: MAIN_HUB_ID, ...main });
      expect(afterRight[1].hubId).toBe(HUB_ALICE);
      expect(afterRight[1].x).toBeCloseTo(pro.x + 80 / k, 1);
      expect(afterRight[1].y).toBeCloseTo(pro.y, 1);
      expect(afterDown[1].x).toBeCloseTo(pro.x, 1);
      expect(afterDown[1].y).toBeCloseTo(pro.y + 40 / k, 1);
      expect(onZoomHub).not.toHaveBeenCalled();
    });

    it("enregistre la place si le focus quitte le centre avant que la touche soit relâchée", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onPlaceHubs } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      hubHandle("Vie pro").focus();

      // Act
      await user.keyboard("{ArrowLeft>}");
      act(() => hubHandle("Vie pro").blur());

      // Assert
      expect(onPlaceHubs).toHaveBeenCalledOnce();
    });

    it("laisse les flèches au ciel tant que les positions ne peuvent pas être enregistrées", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onPlaceHubs } = renderSky(TWO_CENTRES);
      measure();
      const pro = hubCentre("Vie pro");
      hubHandle("Vie pro").focus();

      // Act
      await user.keyboard("{ArrowRight}");

      // Assert
      expect(hubCentre("Vie pro")).toEqual(pro);
      expect(onPlaceHubs).not.toHaveBeenCalled();
    });

    it("déplace le centre glissé et enregistre la place de chaque centre, sans zoomer", () => {
      // Arrange
      const { onPlaceHubs, onZoomHub } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      const { k } = view();
      const main = hubCentre("Principal");
      const pro = hubCentre("Vie pro");

      // Act
      startDrag("Vie pro");
      moveTo("Vie pro", 360);
      fireEvent.pointerUp(hubHandle("Vie pro"), { pointerId: MOUSE });
      fireEvent.click(hubHandle("Vie pro")); // the browser's click at the end of the drag

      // Assert
      expect(onPlaceHubs).toHaveBeenCalledOnce();
      const placements = onPlaceHubs.mock.calls[0][0];
      expect(placements).toHaveLength(2);
      expect(placements[0]).toEqual({ hubId: MAIN_HUB_ID, ...main });
      expect(placements[1].hubId).toBe(HUB_ALICE);
      expect(placements[1].x).toBeCloseTo(pro.x + 60 / k, 1);
      expect(placements[1].y).toBeCloseTo(pro.y, 1);
      expect(onZoomHub).not.toHaveBeenCalled();

      // Act
      fireEvent.click(hubHandle("Vie pro"));

      // Assert
      expect(onZoomHub).toHaveBeenCalledWith(HUB_ALICE);
    });

    it("fait suivre le pointeur au centre pendant le glissement", () => {
      // Arrange
      renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      const { k } = view();
      const pro = hubCentre("Vie pro");

      // Act
      startDrag("Vie pro");
      moveTo("Vie pro", 300, 340);

      // Assert
      expect(hubCentre("Vie pro").y).toBeCloseTo(pro.y + 40 / k, 1);
    });

    it("traite un appui presque immobile comme un clic qui zoome", () => {
      // Arrange
      const { onPlaceHubs, onZoomHub } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();

      // Act
      startDrag("Vie pro");
      moveTo("Vie pro", 302);
      fireEvent.pointerUp(hubHandle("Vie pro"), { pointerId: MOUSE });
      fireEvent.click(hubHandle("Vie pro"));

      // Assert
      expect(onPlaceHubs).not.toHaveBeenCalled();
      expect(onZoomHub).toHaveBeenCalledWith(HUB_ALICE);
    });

    it("remet le centre à sa place si le glissement est interrompu", () => {
      // Arrange
      const { onPlaceHubs } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      const pro = hubCentre("Vie pro");

      // Act
      startDrag("Vie pro");
      moveTo("Vie pro", 400);

      // Assert: the centre follows the pointer, there is a move to undo.
      expect(hubCentre("Vie pro").x).toBeGreaterThan(pro.x);

      // Act
      fireEvent.pointerCancel(hubHandle("Vie pro"), { pointerId: MOUSE });

      // Assert
      expect(hubCentre("Vie pro")).toEqual(pro);
      expect(onPlaceHubs).not.toHaveBeenCalled();
    });

    it("ignore le bouton droit et les autres pointeurs", () => {
      // Arrange
      const { onPlaceHubs } = renderSky({ ...TWO_CENTRES, canMoveHubs: true });
      measure();
      const pro = hubCentre("Vie pro");

      // Act
      startDrag("Vie pro", 2);
      moveTo("Vie pro", 400);
      startDrag("Vie pro");
      fireEvent.pointerMove(hubHandle("Vie pro"), { pointerId: 8, clientX: 400, clientY: 300 });
      fireEvent.pointerUp(hubHandle("Vie pro"), { pointerId: 8 });

      // Assert
      expect(hubCentre("Vie pro")).toEqual(pro);
      expect(onPlaceHubs).not.toHaveBeenCalled();
    });

    it("ne déplace rien tant que les positions ne peuvent pas être enregistrées", () => {
      // Arrange
      const { onPlaceHubs } = renderSky(TWO_CENTRES);
      measure();
      const pro = hubCentre("Vie pro");

      // Act
      startDrag("Vie pro");
      moveTo("Vie pro", 400);
      fireEvent.pointerUp(hubHandle("Vie pro"), { pointerId: MOUSE });

      // Assert
      expect(hubCentre("Vie pro")).toEqual(pro);
      expect(onPlaceHubs).not.toHaveBeenCalled();
    });
  });
});
