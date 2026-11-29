import { describe, expect, it } from "vitest";
import { PANEL_MIN, agentInfo, clampWidth, contextShare } from "./agentInfo";

describe("agent panel (1.22.0)", () => {
  it("takes the last init of Claude Code and the last context size", () => {
    const info = agentInfo({ session: { id: "s" }, turns: [{ runner: "agent-host" }, {}], files: [{ path: "a" }], work_dir: "D:/DEV2/Task/1" }, [
      { kind: "system", data: { subtype: "init", cwd: "old" } },
      { kind: "context", data: { tokens: 1000 } },
      { kind: "system", data: { subtype: "init", cwd: "D:/DEV2", mcp_servers: [{ name: "edt", status: "connected" }] } },
      { kind: "context", data: { tokens: 412000 } },
    ]);
    expect(info.init?.cwd).toBe("D:/DEV2");
    expect(info.context).toBe(412000);
    expect(info.runner).toBe("agent-host");
    expect(info.turns).toBe(2);
    expect(info.workDir).toBe("D:/DEV2/Task/1");
    expect(contextShare(info.context)).toBe(41);
    expect(contextShare(null)).toBeNull();
  });

  it("keeps a panel within its limits", () => {
    expect(clampWidth(100, 1400)).toBe(PANEL_MIN);
    expect(clampWidth(2000, 1400)).toBe(980);
    expect(clampWidth(400, 1400)).toBe(400);
  });
});
