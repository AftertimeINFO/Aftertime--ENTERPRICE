import { describe, expect, it } from "vitest";
import { blockTime, formatDuration, lineTimes, lineTitle } from "./stepTime";

describe("step time (Aftertime 1.15.0)", () => {
  it("formats short, medium and long times", () => {
    expect(formatDuration(400)).toBe("0,4 с");
    expect(formatDuration(12_400)).toBe("12 с");
    expect(formatDuration(65_000)).toBe("1 хв 05 с");
    expect(formatDuration(null)).toBe("");
  });

  it("places line times by block and step and sums a block", () => {
    const blocks = [{ steps: ["a", "b"] }, { steps: ["c"] }];
    const line = (block_index: number, step_index: number, last_ms: number) =>
      ({ block_index, step_index, last_ms, avg_ms: last_ms, max_ms: last_ms, min_ms: last_ms, runs: 1, passes_last: 1 });
    const times = lineTimes(blocks, [line(0, 1, 2000), line(1, 0, 500), line(7, 0, 1)]);
    expect(times.map((time) => time?.last_ms)).toEqual([undefined, 2000, 500]);
    expect(blockTime(times.slice(0, 2))).toBe(2000);
    expect(blockTime([undefined])).toBeNull();
  });

  it("explains loops and the spread over runs in the tooltip", () => {
    expect(lineTitle({ last_ms: 3000, avg_ms: 2000, min_ms: 1000, max_ms: 3000, runs: 3, passes_last: 2 }))
      .toBe("Останній прогін: 3,0 с (2 проходи); за 3 прогонів: середнє 2,0 с, мін 1,0 с, макс 3,0 с");
  });
});
