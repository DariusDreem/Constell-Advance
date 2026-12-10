import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Starfield } from "../../components/cosmos/Starfield";
import { AnimationToggle } from "../../components/motion/AnimationToggle";
import { setReducedMotion } from "../helpers/browser";

/*
 * components/cosmos/Starfield.tsx: the twinkling background, drawn on a canvas
 * at every animation frame. jsdom has no canvas drawing and no animation
 * frames, so both are replaced by fakes the test drives frame by frame.
 */

const STAR_COUNT = 420;

/** A 2D context that only records what is drawn. */
function fakeContext() {
  const alphas: number[] = [];
  const context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillStyle: "",
    set globalAlpha(value: number) {
      alphas.push(value);
    },
  };
  return { context, alphas };
}

/** requestAnimationFrame that waits for the test to run the next frame. */
function fakeAnimationFrames() {
  const waiting = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    waiting.set(nextId, callback);
    return nextId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
  return {
    waiting: () => waiting.size,
    runFrame(time: number) {
      const callbacks = [...waiting.values()];
      waiting.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

function setWindow(width: number, height: number, pixelRatio = 1) {
  Object.assign(window, { innerWidth: width, innerHeight: height, devicePixelRatio: pixelRatio });
}

describe("Starfield", () => {
  let drawing: ReturnType<typeof fakeContext>;
  let frames: ReturnType<typeof fakeAnimationFrames>;

  beforeEach(() => {
    drawing = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      drawing.context as unknown as CanvasRenderingContext2D,
    );
    frames = fakeAnimationFrames();
    setWindow(1000, 600);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("occupe toute la fenêtre, en haute définition sur un écran dense (au plus ×2)", () => {
    // Arrange
    setWindow(1000, 600, 3);

    // Act
    const { container } = render(<Starfield />);

    // Assert
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).toBe(2000);
    expect(canvas.height).toBe(1200);
    expect(drawing.context.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
  });

  it("dessine les 420 étoiles à chaque image puis demande l'image suivante", () => {
    // Arrange
    render(<Starfield />);
    expect(frames.waiting()).toBe(1);

    // Act
    frames.runFrame(0);

    // Assert
    expect(drawing.context.clearRect).toHaveBeenCalledWith(0, 0, 1000, 600);
    expect(drawing.context.arc).toHaveBeenCalledTimes(STAR_COUNT);
    expect(drawing.context.fill).toHaveBeenCalledTimes(STAR_COUNT);
    expect(frames.waiting()).toBe(1);
  });

  it("place les étoiles dans la fenêtre, toujours aux mêmes endroits", () => {
    // Arrange
    render(<Starfield />);
    frames.runFrame(0);
    const first = drawing.context.arc.mock.calls.map(([x, y]) => [x, y]);
    drawing.context.arc.mockClear();

    // Act
    frames.runFrame(5000);

    // Assert
    const second = drawing.context.arc.mock.calls.map(([x, y]) => [x, y]);
    expect(second).toEqual(first);
    for (const [x, y] of first) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1000);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(600);
    }
  });

  it("fait scintiller les étoiles : leur opacité change avec le temps", () => {
    // Arrange
    render(<Starfield />);

    // Act
    frames.runFrame(0);
    const atStart = drawing.alphas.splice(0);
    frames.runFrame(1500);
    const later = drawing.alphas.splice(0);

    // Assert
    expect(later).toHaveLength(STAR_COUNT);
    expect(later).not.toEqual(atStart);
    for (const alpha of [...atStart, ...later]) {
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThanOrEqual(0.8);
    }
  });

  it("suit le redimensionnement de la fenêtre", () => {
    // Arrange
    const { container } = render(<Starfield />);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Act
    setWindow(800, 500);
    window.dispatchEvent(new Event("resize"));

    // Assert
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(500);
  });

  it("arrête l'animation et l'écoute de la fenêtre une fois retiré de la page", () => {
    // Arrange
    const { container, unmount } = render(<Starfield />);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;

    // Act
    unmount();
    setWindow(640, 480);
    window.dispatchEvent(new Event("resize"));

    // Assert
    expect(frames.waiting()).toBe(0);
    expect(canvas.width).toBe(1000);
  });

  describe("mouvement réduit", () => {
    it("dessine un ciel immobile, une seule fois, à sa luminosité moyenne", () => {
      // Arrange
      setReducedMotion(true);

      // Act
      render(<Starfield />);

      // Assert
      expect(drawing.context.arc).toHaveBeenCalledTimes(STAR_COUNT);
      expect(frames.waiting()).toBe(0);
      expect(drawing.alphas).toHaveLength(STAR_COUNT);
      for (const alpha of drawing.alphas) {
        expect(alpha).toBeGreaterThan(0);
        expect(alpha).toBeLessThanOrEqual(0.8 * 0.62);
      }
    });

    it("redessine le même ciel immobile quand la fenêtre change de taille", () => {
      // Arrange
      setReducedMotion(true);
      render(<Starfield />);
      const still = drawing.alphas.splice(0);

      // Act
      setWindow(800, 500);
      window.dispatchEvent(new Event("resize"));

      // Assert
      expect(drawing.context.clearRect).toHaveBeenLastCalledWith(0, 0, 800, 500);
      expect(drawing.alphas).toEqual(still);
      expect(frames.waiting()).toBe(0);
    });

    it("s'arrête si le réglage est activé pendant la visite, et reprend s'il est retiré", () => {
      // Arrange
      render(<Starfield />);
      expect(frames.waiting()).toBe(1);

      // Act & Assert
      act(() => setReducedMotion(true));
      expect(frames.waiting()).toBe(0);
      expect(drawing.context.arc).toHaveBeenCalledTimes(STAR_COUNT);
      act(() => setReducedMotion(false));
      expect(frames.waiting()).toBe(1);
    });

    it("s'arrête quand le visiteur met les animations en pause, et reprend ensuite", () => {
      // Arrange
      render(
        <>
          <AnimationToggle />
          <Starfield />
        </>,
      );
      const pause = screen.getByRole("button", { name: "Mettre les animations en pause" });
      expect(frames.waiting()).toBe(1);

      // Act & Assert
      fireEvent.click(pause);
      expect(frames.waiting()).toBe(0);
      expect(drawing.context.arc).toHaveBeenCalledTimes(STAR_COUNT);
      fireEvent.click(pause);
      expect(frames.waiting()).toBe(1);
    });
  });

  it("n'anime rien quand le navigateur ne fournit pas de contexte 2D", () => {
    // Arrange
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);

    // Act
    const { container } = render(<Starfield />);

    // Assert
    expect(container.querySelector("canvas")).toBeInTheDocument();
    expect(frames.waiting()).toBe(0);
  });
});
