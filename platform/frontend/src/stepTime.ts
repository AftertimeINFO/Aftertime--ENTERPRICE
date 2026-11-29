/** Time of scenario steps (Aftertime 1.15.0, B24 26027): how long each line of a test took. */

export type LineTime = { last_ms: number | null; avg_ms: number; max_ms: number; min_ms: number; runs: number; passes_last: number };

/** A step slower than this is marked in the scenario. */
export const SLOW_MS = 10_000;

/** 0.4 с, 12 с, 1 хв 05 с. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "";
  if (ms < 10_000) return `${(ms / 1000).toFixed(1).replace(".", ",")} с`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} с`;
  return `${Math.floor(seconds / 60)} хв ${String(seconds % 60).padStart(2, "0")} с`;
}

/** Per scenario line (blocks flattened in order) its time from ``/step-durations`` lines, else undefined. */
export function lineTimes(blocks: { steps?: string[] }[], lines: (LineTime & { block_index: number; step_index: number })[]): (LineTime | undefined)[] {
  const offsets: number[] = [];
  let total = 0;
  for (const block of blocks) { offsets.push(total); total += (block.steps || []).length; }
  const result: (LineTime | undefined)[] = new Array(total).fill(undefined);
  for (const line of lines) {
    if (line.block_index == null || line.block_index < 0 || line.block_index >= offsets.length) continue;
    const index = offsets[line.block_index] + line.step_index;
    if (index >= 0 && index < total) result[index] = line;
  }
  return result;
}

/** The time of a block in the latest run: the sum of its lines. */
export function blockTime(times: (LineTime | undefined)[]): number | null {
  const known = times.filter((time): time is LineTime => time?.last_ms != null);
  return known.length ? known.reduce((sum, time) => sum + (time.last_ms || 0), 0) : null;
}

/** Tooltip of a line: the latest run, then over how many runs. */
export function lineTitle(time: LineTime): string {
  const parts = [`Останній прогін: ${formatDuration(time.last_ms)}${time.passes_last > 1 ? ` (${time.passes_last} проходи)` : ""}`];
  if (time.runs > 1) parts.push(`за ${time.runs} прогонів: середнє ${formatDuration(time.avg_ms)}, мін ${formatDuration(time.min_ms)}, макс ${formatDuration(time.max_ms)}`);
  return parts.join("; ");
}
