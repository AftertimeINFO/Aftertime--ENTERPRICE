import { describe, expect, it } from "vitest";
import { agentMark, agentMarkTitle, bbText, sessionsByTask } from "./devTasks";

describe("tasks view", () => {
  it("colours the agent icon by the task and the agent", () => {
    const by = sessionsByTask([
      { id: "a", task_id: 1, status: "idle" }, { id: "b", task_id: 1, status: "running" },
      { id: "c", task_id: 2, status: "stopped" }, { id: "d", task_id: 3, status: "idle", archived: true }, { id: "e", task_id: null },
    ]);
    expect(by.get(1)?.map((item) => item.id)).toEqual(["a", "b"]);
    expect(agentMark(by.get(1), true)).toEqual({ state: "idle", running: true, asking: false });
    expect(agentMark(by.get(2), false)).toEqual({ state: "done", running: false, asking: false });
    expect(agentMark(by.get(3), true)).toEqual({ state: "none", running: false });
    expect(agentMarkTitle({ state: "none", running: false })).toContain("створити");
  });

  it("keeps the text of Bitrix24 BBCode", () => {
    expect(bbText("[B]Мета[/B][br]Див. [URL=https://x/1]картку[/URL] і [USER=5]Іван[/USER]\r\n[LIST][*]раз[*]два[/LIST]"))
      .toBe("Мета\nДив. картку (https://x/1) і Іван\n\n• раз\n• два");
    expect(bbText("[url=https://a]https://a[/url] &quot;x&quot;")).toBe("https://a \"x\"");
    expect(bbText("Термін: [TIMESTAMP=1796022000 FORMAT=LONG_DATE_FORMAT]")).toMatch(/^Термін: \d\d\.\d\d\.2026/);
  });
});

describe("agent waiting for a person (1.19.0)", () => {
  it("is red while a session waits for an answer, the digits stand still", () => {
    const mark = agentMark([{ status: "approval" }, { status: "idle" }], true);
    expect(mark).toEqual({ state: "idle", running: false, asking: true });
    expect(agentMarkTitle(mark)).toMatch(/чекає вашої відповіді/);
    expect(agentMark([{ status: "running" }], true).asking).toBe(false);
  });
});
