import { describe, expect, it } from "vitest";
import { fitViewport } from "./bpmnFit";

describe("fitViewport (1.64.1)", () => {
  const canvas = (width: number, height: number, fail = false) => {
    const calls: string[] = [];
    return { calls, getSize: () => ({ width, height }), zoom: (how: string) => { if (fail) throw new TypeError("non-finite"); calls.push(how); } };
  };
  it("fits a visible diagram", () => {
    const visible = canvas(800, 400);
    expect(fitViewport(visible)).toBe(true);
    expect(visible.calls).toEqual(["fit-viewport"]);
  });
  it("skips a hidden or zero-sized field instead of throwing", () => {
    for (const hidden of [canvas(0, 400), canvas(800, 0), canvas(0, 0)]) {
      expect(fitViewport(hidden)).toBe(false);
      expect(hidden.calls).toEqual([]);
    }
    expect(fitViewport(null)).toBe(false);
  });
  it("swallows the error of bpmn-js (an empty diagram)", () => {
    expect(fitViewport(canvas(800, 400, true))).toBe(false);
  });
});
