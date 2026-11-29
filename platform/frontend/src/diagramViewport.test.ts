import { describe, expect, it } from "vitest";
import { centreOn, fit, fitWidth, keepVisible, MAX_SCALE, visibleArea, zoomAt } from "./diagramViewport";

describe("diagram viewport", () => {
  it("fits a large diagram whole and centred, never above 100%", () => {
    const view = fit({ width: 2000, height: 1000 }, { width: 1048, height: 600 });
    expect(view.scale).toBeCloseTo(0.5);
    expect(view.x).toBeCloseTo((1048 - 1000) / 2);
    expect(fit({ width: 200, height: 100 }, { width: 1000, height: 600 }).scale).toBe(1);
    expect(fitWidth({ width: 2000, height: 5000 }, { width: 1048, height: 600 }).y).toBe(24);
  });

  it("zooms at the pointer: the point under it stays", () => {
    const view = { scale: 1, x: 100, y: 50 };
    const point = { x: 400, y: 300 };
    const before = { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale };
    const next = zoomAt(view, 2, point);
    expect(next.scale).toBe(2);
    expect((point.x - next.x) / next.scale).toBeCloseTo(before.x);
    expect((point.y - next.y) / next.scale).toBeCloseTo(before.y);
    expect(zoomAt({ scale: 2.9, x: 0, y: 0 }, 10, point).scale).toBe(MAX_SCALE);
  });

  it("keeps a part of the diagram on screen", () => {
    const window = { width: 800, height: 600 }, content = { width: 1000, height: 1000 };
    expect(keepVisible({ scale: 1, x: -5000, y: 0 }, content, window).x).toBe(80 - 1000);
    expect(keepVisible({ scale: 1, x: 5000, y: 0 }, content, window).x).toBe(800 - 80);
  });

  it("minimap frame and centring", () => {
    const view = { scale: 0.5, x: -100, y: -50 };
    expect(visibleArea(view, { width: 800, height: 600 })).toEqual({ x: 200, y: 100, width: 1600, height: 1200 });
    const centred = centreOn(view, { x: 1000, y: 500 }, { width: 800, height: 600 });
    expect(centred.x).toBe(400 - 500);
    expect(centred.y).toBe(300 - 250);
  });
});
