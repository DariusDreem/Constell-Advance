import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { usePrefersReducedMotion } from "../../components/motion/usePrefersReducedMotion";
import { reducedMotionListeners, setReducedMotion } from "../helpers/browser";

/*
 * components/motion/usePrefersReducedMotion.ts: reads the visitor's "reduce
 * motion" system setting (prefers-reduced-motion) and follows it live.
 */

function ReducedMotionProbe() {
  return <p>{usePrefersReducedMotion() ? "réduit" : "normal"}</p>;
}

describe("usePrefersReducedMotion", () => {
  const matchMedia = window.matchMedia;

  afterEach(() => {
    window.matchMedia = matchMedia;
  });

  it("vaut faux quand le visiteur n'a rien demandé", () => {
    // Act
    const { result } = renderHook(() => usePrefersReducedMotion());

    // Assert
    expect(result.current).toBe(false);
  });

  it("vaut vrai quand le système demande moins de mouvement", () => {
    // Arrange
    setReducedMotion(true);

    // Act
    const { result } = renderHook(() => usePrefersReducedMotion());

    // Assert
    expect(result.current).toBe(true);
  });

  it("suit le réglage s'il change pendant la visite", () => {
    // Arrange
    const { result } = renderHook(() => usePrefersReducedMotion());

    // Act & Assert
    act(() => setReducedMotion(true));
    expect(result.current).toBe(true);
    act(() => setReducedMotion(false));
    expect(result.current).toBe(false);
  });

  it("cesse d'écouter le réglage une fois le composant retiré", () => {
    // Arrange
    const { unmount } = renderHook(() => usePrefersReducedMotion());
    expect(reducedMotionListeners()).toBe(1);

    // Act
    unmount();

    // Assert
    expect(reducedMotionListeners()).toBe(0);
  });

  it("vaut faux sur un navigateur sans matchMedia", () => {
    // Arrange
    Reflect.deleteProperty(window, "matchMedia");

    // Act
    const { result } = renderHook(() => usePrefersReducedMotion());

    // Assert
    expect(result.current).toBe(false);
  });

  it("suppose « aucune préférence » lors du rendu serveur, qui ne peut pas la connaître", () => {
    // Arrange
    setReducedMotion(true);

    // Act
    const html = renderToString(<ReducedMotionProbe />);

    // Assert
    expect(html).toBe("<p>normal</p>");
  });
});
