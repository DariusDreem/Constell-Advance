import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { StarNode } from "../../components/constellation/StarNode";
import type { LayoutNode } from "../../lib/constellation/layout";
import type { Star, StarStatus } from "../../lib/constellation/types";
import { DOMAIN_SPORT, STAR_10KM } from "../helpers/sky-fixtures";
import { TEN_KM } from "../helpers/sky-model";

/*
 * components/constellation/StarNode.tsx: one star of the sky, drawn in SVG.
 * It is a button for assistive technologies: name, status, pressed state and
 * Enter / Space, like a real <button>.
 */

const NODE: LayoutNode = {
  starId: STAR_10KM,
  domainId: DOMAIN_SPORT,
  secondaryDomainId: null,
  x: 120,
  y: -40,
  angle: 0,
  radius: 120,
  depth: 1,
  onBorder: false,
};

interface Options {
  star?: Star;
  status?: StarStatus;
  selected?: boolean;
  dimmed?: boolean;
  showLabel?: boolean;
  secondaryColor?: string | null;
}

function renderNode({
  star = TEN_KM,
  status = "available",
  selected = false,
  dimmed = false,
  showLabel = false,
  secondaryColor = null,
}: Options = {}) {
  const onSelect = vi.fn();
  const onSkyClick = vi.fn();
  const onSkyDoubleClick = vi.fn();
  render(
    <svg onClick={onSkyClick} onDoubleClick={onSkyDoubleClick}>
      <StarNode
        node={NODE}
        star={star}
        status={status}
        color="#7dd3fc"
        secondaryColor={secondaryColor}
        selected={selected}
        details="Palier, domaine Sport, après 5 km"
        dimmed={dimmed}
        showLabel={showLabel}
        labelScale={1}
        onSelect={onSelect}
      />
    </svg>,
  );
  return { onSelect, onSkyClick, onSkyDoubleClick, node: screen.getByRole("button") };
}

const labelLines = () => [...document.querySelectorAll("tspan")].map((line) => line.textContent);

describe("StarNode", () => {
  describe("accessibilité", () => {
    it.each([
      ["achieved", "Atteinte"],
      ["available", "Accessible"],
      ["locked", "Verrouillée"],
    ] as const)("annonce le titre et le statut « %s » dans son nom", (status, label) => {
      // Act
      const { node } = renderNode({ status });

      // Assert
      expect(node).toHaveAccessibleName(`10 km, ${label}`);
      expect(node).toHaveAttribute("tabindex", "0");
    });

    it("décrit ce que montre le dessin autour d'elle", () => {
      // Act
      const { node } = renderNode();

      // Assert
      expect(node).toHaveAccessibleDescription("Palier, domaine Sport, après 5 km");
    });

    it("porte son propre anneau de focus, montré par la feuille de style au focus clavier", () => {
      // Act
      const { node } = renderNode();

      // Assert: a direct child, as « :focus-visible > .focus-ring » expects, around the star.
      const ring = node.querySelector(":scope > .focus-ring");
      expect(ring).not.toBeNull();
      expect(ring).toHaveAttribute("fill", "none");
    });

    it("indique si l'étoile est sélectionnée", () => {
      // Act
      renderNode({ selected: true });

      // Assert
      expect(screen.getByRole("button", { pressed: true })).toBeInTheDocument();
    });

    it("se sélectionne au clavier avec Entrée ou Espace", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect } = renderNode();

      // Act
      await user.tab();
      await user.keyboard("{Enter}");
      await user.keyboard(" ");
      await user.keyboard("a");

      // Assert
      expect(onSelect.mock.calls).toEqual([[STAR_10KM], [STAR_10KM]]);
    });
  });

  describe("souris", () => {
    it("se sélectionne d'un clic sans désélectionner via le ciel en dessous", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSelect, onSkyClick, node } = renderNode();

      // Act
      await user.click(node);

      // Assert
      expect(onSelect).toHaveBeenCalledWith(STAR_10KM);
      expect(onSkyClick).not.toHaveBeenCalled();
    });

    it("n'ouvre pas la création de palier sur un double-clic", async () => {
      // Arrange
      const user = userEvent.setup();
      const { onSkyDoubleClick, node } = renderNode();

      // Act
      await user.dblClick(node);

      // Assert
      expect(onSkyDoubleClick).not.toHaveBeenCalled();
    });
  });

  describe("nom affiché", () => {
    it("reste caché tant que l'étoile n'est ni survolée, ni ciblée, ni sélectionnée", () => {
      // Act
      renderNode();

      // Assert
      expect(document.querySelector("text")).toBeNull();
    });

    it("apparaît au survol et disparaît ensuite", () => {
      // Arrange
      const { node } = renderNode();

      // Act & Assert
      fireEvent.pointerEnter(node);
      expect(labelLines()).toEqual(["10 km"]);
      fireEvent.pointerLeave(node);
      expect(document.querySelector("text")).toBeNull();
    });

    it("apparaît quand l'étoile reçoit le focus clavier", async () => {
      // Arrange
      const user = userEvent.setup();
      renderNode();

      // Act
      await user.tab();

      // Assert
      expect(labelLines()).toEqual(["10 km"]);

      // Act
      await user.tab();

      // Assert
      expect(document.querySelector("text")).toBeNull();
    });

    it.each<{ state: string; options: Options }>([
      { state: "sélectionnée", options: { selected: true } },
      { state: "affichée en grand par le zoom", options: { showLabel: true } },
    ])("est toujours visible pour une étoile $state", ({ options }) => {
      // Act
      renderNode(options);

      // Assert
      expect(labelLines()).toEqual(["10 km"]);
    });

    it("coupe un titre long en deux lignes au mot le plus proche du milieu", () => {
      // Act
      renderNode({ star: { ...TEN_KM, title: "Courir le semi de Paris" }, showLabel: true });

      // Assert: two lines, read as one sentence, found in the star's name (WCAG 2.5.3).
      expect(labelLines()).toEqual(["Courir le", "semi de Paris"]);
      expect(document.querySelector("text")).toHaveTextContent(/^Courir le semi de Paris$/);
      expect(screen.getByRole("button")).toHaveAccessibleName("Courir le semi de Paris, Accessible");
    });

    it("abrège une ligne trop longue avec des points de suspension", () => {
      // Act
      renderNode({ star: { ...TEN_KM, title: "Anticonstitutionnellement" }, showLabel: true });

      // Assert
      expect(labelLines()).toEqual(["Anticonstitutionnel…"]);
    });
  });

  describe("apparence", () => {
    it("n'a pas de halo quand elle est verrouillée", () => {
      // Act
      renderNode({ status: "locked" });

      // Assert: grey, but fully opaque so that it stays visible (3:1, see tests/contrast.test.ts).
      expect(document.querySelector('circle[fill^="url(#halo-"]')).toBeNull();
      expect(document.querySelector("path")).toHaveAttribute("fill", "#716d8a");
      expect(document.querySelector("path")).toHaveAttribute("fill-opacity", "1");
    });

    it("brille d'un halo blanc quand elle est atteinte", () => {
      // Act
      renderNode({ status: "achieved" });

      // Assert
      expect(document.querySelector('circle[fill="url(#halo-white)"]')).not.toBeNull();
      expect(document.querySelector("path")).toHaveAttribute("filter", "url(#star-glow)");
    });

    it("porte un anneau de progression proportionnel à l'objectif chiffré", () => {
      // Act
      renderNode({ star: { ...TEN_KM, targetValue: 10, currentValue: 5 } });

      // Assert
      const circumference = 2 * Math.PI * (7 + 6);
      const ring = document.querySelector('circle[transform="rotate(-90)"]');
      expect(ring).toHaveAttribute("stroke-dasharray", `${circumference / 2} ${circumference}`);
    });

    it("montre la couleur du second domaine d'une étoile passerelle", () => {
      // Act
      renderNode({ secondaryColor: "#fcd34d" });

      // Assert
      expect(document.querySelector('circle[fill="#fcd34d"]')).not.toBeNull();
    });

    it("s'estompe quand un autre domaine est mis en avant", () => {
      // Act
      const { node } = renderNode({ dimmed: true });

      // Assert
      expect(node).toHaveStyle({ opacity: "0.5" });
    });
  });
});
