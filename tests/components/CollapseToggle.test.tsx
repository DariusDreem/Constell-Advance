import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CollapseToggle } from "../../components/sidebar/CollapseToggle";
import { MotionProvider } from "../../components/motion/MotionProvider";
import { CIRCLE_PINCH, sparklePath } from "../../lib/constellation/shapes";
import { setReducedMotion } from "../helpers/browser";
import { animationFrames } from "../helpers/frames";

/*
 * components/sidebar/CollapseToggle.tsx: the black hole that turns into a star
 * when the panel is collapsed. The change of shape lasts 0.6 s, unless the
 * visitor asked for less motion. Rendered inside MotionProvider, as in the app.
 */

const HOLE = sparklePath(5.6, CIRCLE_PINCH);
const STAR = sparklePath(13, 0.14);

function renderToggle() {
  const view = (collapsed: boolean) => (
    <MotionProvider>
      <CollapseToggle collapsed={collapsed} onToggle={vi.fn()} />
    </MotionProvider>
  );
  const { rerender } = render(view(false));
  const shape = () => screen.getByRole("button").querySelector("path:not([class])") as SVGPathElement;
  return { shape, collapse: () => rerender(view(true)) };
}

describe("CollapseToggle", () => {
  it("montre le trou noir quand le panneau est ouvert", () => {
    // Act
    const { shape } = renderToggle();

    // Assert
    expect(screen.getByRole("button", { name: "Réduire le panneau" })).toHaveAttribute("aria-expanded", "true");
    expect(shape()).toHaveAttribute("d", HOLE);
  });

  it("devient une étoile d'un coup quand le visiteur demande moins de mouvement", async () => {
    // Arrange
    setReducedMotion(true);
    const { shape, collapse } = renderToggle();

    // Act
    collapse();
    await animationFrames(2);

    // Assert
    expect(screen.getByRole("button", { name: "Déployer le panneau" })).toHaveAttribute("aria-expanded", "false");
    expect(shape()).toHaveAttribute("d", STAR);
  });

  it("devient une étoile d'un coup quand le visiteur a mis les animations en pause", async () => {
    // Arrange
    window.localStorage.setItem("constellation:animations", "paused");
    const { shape, collapse } = renderToggle();

    // Act
    collapse();
    await animationFrames(2);

    // Assert
    expect(shape()).toHaveAttribute("d", STAR);
  });

  it("se transforme progressivement en étoile sinon", async () => {
    // Arrange
    const { shape, collapse } = renderToggle();

    // Act
    collapse();
    await animationFrames(2);

    // Assert
    expect(shape().getAttribute("d")).not.toBe(STAR);
    await vi.waitFor(() => expect(shape()).toHaveAttribute("d", STAR), { timeout: 3000 });
  });
});
