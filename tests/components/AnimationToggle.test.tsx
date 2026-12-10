import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { motion } from "motion/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnimationToggle } from "../../components/motion/AnimationToggle";
import { MotionProvider } from "../../components/motion/MotionProvider";
import { animationFrames } from "../helpers/frames";

/*
 * components/motion/AnimationToggle.tsx: the button that pauses every
 * animation of the site (WCAG 2.2.2, RGAA 13.8), rendered inside
 * MotionProvider as in the app (app/layout.tsx).
 */

function renderToggle() {
  render(
    <MotionProvider>
      <AnimationToggle />
      <motion.div
        data-testid="boite"
        initial={{ scale: 0.5 }}
        animate={{ scale: 1 }}
        transition={{ duration: 5 }}
      />
    </MotionProvider>,
  );
  return screen.getByRole("button", { name: "Mettre les animations en pause" });
}

describe("AnimationToggle", () => {
  afterEach(() => {
    delete document.documentElement.dataset.animations;
  });

  it("est un bouton bascule, relâché tant que rien n'est en pause", () => {
    // Act
    const button = renderToggle();

    // Assert
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAttribute("title", "Mettre les animations en pause");
    expect(document.documentElement).not.toHaveAttribute("data-animations");
  });

  it("met en pause les animations CSS de toute la page, au clavier", async () => {
    // Arrange
    const user = userEvent.setup();
    const button = renderToggle();

    // Act
    await user.tab();
    await user.keyboard("{Enter}");

    // Assert
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAttribute("title", "Relancer les animations");
    expect(document.documentElement).toHaveAttribute("data-animations", "paused");
  });

  it("relance les animations au second appui", async () => {
    // Arrange
    const user = userEvent.setup();
    const button = renderToggle();
    await user.click(button);

    // Act
    await user.click(button);

    // Assert
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement).not.toHaveAttribute("data-animations");
  });

  it("rend instantanés les mouvements motion quand la page s'ouvre en pause", async () => {
    // Arrange
    window.localStorage.setItem("constellation:animations", "paused");

    // Act
    renderToggle();
    await animationFrames(3);

    // Assert
    expect(screen.getByRole("button", { name: "Mettre les animations en pause" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("boite").style.transform).toBe("none");
  });
});
