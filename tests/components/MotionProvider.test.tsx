import { render, screen } from "@testing-library/react";
import { motion } from "motion/react";
import { describe, expect, it } from "vitest";
import { MotionProvider } from "../../components/motion/MotionProvider";
import { setReducedMotion } from "../helpers/browser";
import { animationFrames } from "../helpers/frames";

/*
 * components/motion/MotionProvider.tsx: wraps the pages (app/layout.tsx) so that
 * every motion animation follows the "reduce motion" setting. The box below
 * grows and fades in over 5 seconds, like the star panel does in 0.18 s.
 */

function renderGrowingBox() {
  render(
    <MotionProvider>
      <motion.div
        data-testid="boite"
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 5 }}
      >
        Contenu
      </motion.div>
    </MotionProvider>,
  );
  return screen.getByTestId("boite");
}

describe("MotionProvider", () => {
  it("affiche son contenu", () => {
    // Act
    renderGrowingBox();

    // Assert
    expect(screen.getByText("Contenu")).toBeInTheDocument();
  });

  it("rend les mouvements instantanés quand le visiteur demande moins de mouvement", async () => {
    // Arrange
    setReducedMotion(true);
    const box = renderGrowingBox();

    // Act
    await animationFrames(3);

    // Assert: already at full size, while the fade still plays.
    expect(box.style.transform).toBe("none");
    expect(Number(box.style.opacity)).toBeLessThan(1);
  });

  it("anime les mouvements sinon", async () => {
    // Arrange
    const box = renderGrowingBox();

    // Act
    await animationFrames(3);

    // Assert
    expect(box.style.transform).toMatch(/^scale\(0\.5\d*\)$/);
  });
});
