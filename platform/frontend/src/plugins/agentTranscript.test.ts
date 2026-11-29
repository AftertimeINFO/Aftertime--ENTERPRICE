import { describe, expect, it } from "vitest";
import { agentQuestions, answerText, describeTool, groupTranscript, systemLine, toolTitle, transcript, usd } from "./agentTranscript";

describe("agent transcript", () => {
  it("pairs a tool call with its result, denial and decision", () => {
    const items = transcript([
      { seq: 1, at: "a", kind: "user", data: { text: "Зроби", mode: "plan" } },
      { seq: 2, at: "b", kind: "status", data: { status: "running", lock: "edt:CORE_DEV" } },
      { seq: 3, at: "c", kind: "tool_use", data: { id: "u1", name: "Bash", input: { command: "ls" } } },
      { seq: 4, at: "d", kind: "approval_request", data: { id: "a1", tool: "Bash", tool_use_id: "u1" } },
      { seq: 5, at: "e", kind: "approval", data: { id: "a1", decision: "allow" } },
      { seq: 6, at: "f", kind: "tool_result", data: { tool_use_id: "u1", content: "ok", is_error: false } },
      { seq: 7, at: "g", kind: "tool_use", data: { id: "u2", name: "Bash", input: { command: "git push" } } },
      { seq: 8, at: "h", kind: "denied", data: { tool: "Bash", tool_use_id: "u2", rule: "git\\s+push" } },
      { seq: 9, at: "i", kind: "thinking", data: { text: "думаю", parent: "x" } },
      { seq: 10, at: "j", kind: "finish", data: { status: "done", cost_usd: 0.5, num_turns: 3 } },
    ]);
    expect(items.map((item) => item.kind)).toEqual(["user", "status", "tool", "tool", "thinking", "finish"]);
    const [, status, first, second, thinking] = items as any[];
    expect(status.text).toContain("edt:CORE_DEV");
    expect(first.result).toEqual({ text: "ok", error: false });
    expect(first.decision.decision).toBe("allow");
    expect(second.denied).toBe("git\\s+push");
    expect(thinking.sub).toBe(true);
  });

  it("folds the work between answers into activity blocks", () => {
    const items = transcript([
      { seq: 1, at: "a", kind: "user", data: { text: "Зроби" } },
      { seq: 2, at: "b", kind: "thinking", data: { text: "думаю" } },
      { seq: 3, at: "c", kind: "tool_use", data: { id: "u1", name: "Grep", input: { pattern: "x" } } },
      { seq: 4, at: "d", kind: "tool_use", data: { id: "u2", name: "Bash", input: { command: "git push" } } },
      { seq: 5, at: "e", kind: "denied", data: { tool_use_id: "u2", rule: "git" } },
      { seq: 6, at: "f", kind: "text", data: { text: "знайдено", parent: "u9" } },
      { seq: 7, at: "g", kind: "tool_use", data: { id: "u3", name: "Grep", input: { pattern: "y" } } },
      { seq: 8, at: "h", kind: "text", data: { text: "Відповідь" } },
      { seq: 9, at: "i", kind: "tool_use", data: { id: "u4", name: "Read", input: { file_path: "a" } } },
    ]);
    const blocks = groupTranscript(items);
    expect(blocks.map((block) => block.type)).toEqual(["item", "activity", "item", "activity"]);
    const first = blocks[1] as Extract<typeof blocks[number], { type: "activity" }>;
    expect(first.items).toHaveLength(5);
    expect([first.tools, first.failed, first.names]).toEqual([3, 1, ["Grep", "Bash"]]);
    expect((blocks[3] as any).last.name).toBe("Read");
  });

  it("shortens the session start line", () => {
    const line = systemLine({ claude_code_version: "2.1.332", model: "m", tools: 140,
      mcp_servers: [{ name: "edt", status: "connected" }, { name: "Gmail", status: "needs-auth" }] });
    expect(line.text).toBe("Claude Code 2.1.332 · m · інструментів 140 · MCP: edt (ще 1 без підключення)");
    expect(line.title).toContain("Gmail: needs-auth");
  });

  it("keeps the agent's questions and the answers in the conversation", () => {
    const questions = [{ question: "Яка технологія?", header: "Технологія", options: [{ label: "HTML", description: "поле" }] },
      { question: "Які дані?", multiSelect: true, options: [{ label: "Залишок" }] }];
    const items = transcript([
      { seq: 1, at: "a", kind: "tool_use", data: { id: "u1", name: "Grep", input: { pattern: "x" } } },
      { seq: 2, at: "b", kind: "tool_use", data: { id: "q1", name: "AskUserQuestion", input: { questions } } },
      { seq: 3, at: "c", kind: "approval_request", data: { id: "a1", tool: "AskUserQuestion", tool_use_id: "q1" } },
      { seq: 4, at: "d", kind: "approval", data: { id: "a1", decision: "allow", answers: { "Яка технологія?": "HTML", "Які дані?": ["Залишок", "свої"] } } },
    ]);
    const blocks = groupTranscript(items);
    expect(blocks.map((block) => block.type)).toEqual(["activity", "item"]);
    const asked = (blocks[1] as any).item;
    expect(asked.decision.answers["Яка технологія?"]).toBe("HTML");
    expect(agentQuestions(asked.input).map((item) => [item.header, item.multiSelect, item.options.length])).toEqual([["Технологія", false, 1], ["", true, 1]]);
    expect(answerText(asked.decision.answers["Які дані?"])).toBe("Залишок, свої");
    expect(toolTitle("AskUserQuestion")).toBe("Питання агента");
    expect(describeTool("AskUserQuestion", { questions })).toBe("Технологія · Які дані?");
  });

  it("marks the calls the permission engine of Aftertime decided", () => {
    const items = transcript([
      { seq: 1, at: "a", kind: "tool_use", data: { id: "u1", name: "Bash", input: { command: "ls" } } },
      { seq: 2, at: "b", kind: "policy", data: { tool_use_id: "u1", decision: "allow", rule: "Читання файлів" } },
      { seq: 3, at: "c", kind: "tool_use", data: { id: "u2", name: "Bash", input: { command: "x" } } },
      { seq: 4, at: "d", kind: "policy", data: { tool_use_id: "u2", decision: "deny", reason: "правило" } },
    ]) as any[];
    expect(items.map((item) => item.policy?.decision)).toEqual(["allow", "deny"]);
    expect((groupTranscript(items)[0] as any).failed).toBe(1);
  });

  it("describes calls", () => {
    expect(describeTool("Bash", { command: "dir" })).toBe("dir");
    expect(describeTool("mcp__edt__get_project_errors", {})).toBe("edt · get_project_errors");
    expect(toolTitle("mcp__edt__read_module_source")).toBe("edt: read_module_source");
    expect(usd(0.1234)).toBe("$0.123");
  });
});
