import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAnimationsPaused, useAnimationsStopped } from "../../components/motion/useAnimationsPaused";
import { setReducedMotion } from "../helpers/browser";

/*
 * components/motion/useAnimationsPaused.ts: the visitor's choice to pause the
 * animations, remembered between visits (components/storedChoice.ts), and
 * useAnimationsStopped, which also follows the system's "reduce motion" setting.
 */

const KEY = "constellation:animations";

describe("useAnimationsPaused", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ne met rien en pause à la première visite", () => {
    // Act
    const { result } = renderHook(() => useAnimationsPaused());

    // Assert
    expect(result.current[0]).toBe(false);
  });

  it("met en pause et retient le choix pour la prochaine visite", () => {
    // Arrange
    const { result } = renderHook(() => useAnimationsPaused());

    // Act
    act(() => result.current[1](true));

    // Assert
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(KEY)).toBe("paused");
  });

  it("relance les animations", () => {
    // Arrange
    window.localStorage.setItem(KEY, "paused");
    const { result } = renderHook(() => useAnimationsPaused());

    // Act
    act(() => result.current[1](false));

    // Assert
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem(KEY)).toBe("running");
  });

  it("retrouve le choix d'une visite précédente", () => {
    // Arrange
    window.localStorage.setItem(KEY, "paused");

    // Act
    const { result } = renderHook(() => useAnimationsPaused());

    // Assert
    expect(result.current[0]).toBe(true);
  });

  it("ignore une valeur enregistrée inconnue", () => {
    // Arrange
    window.localStorage.setItem(KEY, "peut-être");

    // Act
    const { result } = renderHook(() => useAnimationsPaused());

    // Assert
    expect(result.current[0]).toBe(false);
  });

  it("partage le choix entre tous les composants de la page", () => {
    // Arrange
    const button = renderHook(() => useAnimationsPaused());
    const sky = renderHook(() => useAnimationsPaused());

    // Act
    act(() => button.result.current[1](true));

    // Assert
    expect(sky.result.current[0]).toBe(true);
  });

  it("suit un choix fait dans un autre onglet", () => {
    // Arrange
    const { result } = renderHook(() => useAnimationsPaused());

    // Act: another tab writes the choice; the browser sends a storage event.
    act(() => {
      window.localStorage.setItem(KEY, "paused");
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });

    // Assert
    expect(result.current[0]).toBe(true);
  });

  it("garde le choix pendant la visite quand le navigateur refuse le stockage", () => {
    // Arrange
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Stockage refusé", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Stockage refusé", "SecurityError");
    });
    const { result } = renderHook(() => useAnimationsPaused());

    // Act & Assert
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });
});

describe("useAnimationsStopped", () => {
  it("laisse les animations tourner par défaut", () => {
    // Act
    const { result } = renderHook(() => useAnimationsStopped());

    // Assert
    expect(result.current).toBe(false);
  });

  it("arrête tout quand le système demande moins de mouvement", () => {
    // Arrange
    setReducedMotion(true);

    // Act
    const { result } = renderHook(() => useAnimationsStopped());

    // Assert
    expect(result.current).toBe(true);
  });

  it("arrête tout quand le visiteur a mis les animations en pause", () => {
    // Arrange
    const { result } = renderHook(() => ({ stopped: useAnimationsStopped(), paused: useAnimationsPaused() }));

    // Act
    act(() => result.current.paused[1](true));

    // Assert
    expect(result.current.stopped).toBe(true);
  });
});
