import { describe, expect, it } from "vitest";
import { anyRunning, coveredTasks, hm, RUN_STATES } from "./stages";

describe("stages of a task (1.32.0)", () => {
  it("shows minutes as h:mm", () => {
    expect(hm(65)).toBe("1:05");
    expect(hm(5)).toBe("0:05");
  });
  it("refreshes faster while a hook runs", () => {
    expect(anyRunning({ runs: [{ status: "success" }, { status: "running" }] })).toBe(true);
    expect(anyRunning({ runs: [{ status: "failed" }] })).toBe(false);
    expect(anyRunning(null)).toBe(false);
  });
  it("names the states in Ukrainian", () => {
    expect(RUN_STATES.running).toBe("виконується");
    expect(RUN_STATES.failed).toBe("помилка");
  });
  it("one update for several tasks (hooks 0.9.0)", () => {
    expect(anyRunning({ runs: [{ status: "queued" }] })).toBe(true);
    expect(RUN_STATES.queued).toBe("у черзі");
    const run = { task_id: 26126, covers: [{ task_id: 26126, version: "1.2.3.4" }, { task_id: 26128, version: "1.2.3.5" },
      { task_id: 26129, version: "1.2.3.3", by: "covered" }] };
    expect(coveredTasks(run, 26128)).toBe("#26126 1.2.3.4, #26128 (ця) 1.2.3.5, #26129 1.2.3.3 ↺");
    expect(coveredTasks({ covers: [{ task_id: 26126 }] }, 26126)).toBe("");
    expect(coveredTasks({}, 1)).toBe("");
  });
});
