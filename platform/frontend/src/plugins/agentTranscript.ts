import type { Row } from "../api";

/** Agents plugin (1.12.0): events of a session as the items of its transcript (a tool call carries its result). */
export type TranscriptItem =
  | { kind: "user"; seq: number; at: string; text: string; mode?: string; images?: Row[] }
  | { kind: "text" | "thinking" | "notice" | "error"; seq: number; at: string; text: string; sub: boolean }
  | { kind: "tool"; seq: number; at: string; id: string; name: string; input: Row; sub: boolean; result?: { text: string; error: boolean }; denied?: string; decision?: Row; policy?: Row }
  | { kind: "status"; seq: number; at: string; text: string }
  | { kind: "finish"; seq: number; at: string; status: string; cost: number; turns?: number; error?: string | null }
  | { kind: "system"; seq: number; at: string; data: Row };

export const MODE_TITLES: Record<string, string> = {
  plan: "Спершу план", default: "Схвалювати все", acceptEdits: "Приймати правки",
  // 1.109.0 (AftertimeINFO/Aftertime--ENTERPRICE#5): the other permission modes of the Claude Agent SDK
  auto: "Авто (класифікатор Claude)", dontAsk: "Не питати", bypassPermissions: "Без схвалень",
};
/** 1.109.0: what each mode means for the person (the hint under «Режим»). */
export const MODE_HINTS: Record<string, string> = {
  plan: "Спершу агент складе план і чекатиме його схвалення.",
  default: "Що не дозволено правилами Aftertime, ви схвалюєте.",
  acceptEdits: "Правки файлів у робочій теці приймаються без питання.",
  auto: "Що не вирішили правила Aftertime, схвалює класифікатор Claude; заборони Aftertime діють.",
  dontAsk: "Агент не питає: що правила Aftertime не дозволяють, відхиляється без вас.",
  bypassPermissions: "Без схвалень, лише в контурі «лише читання»; заборони Aftertime і контуру діють.",
};
const READ_ONLY_MODES = ["bypassPermissions"];
/** 1.109.0: the modes of a contour - a write contour does not get the modes without approvals (the server checks too). */
export function modesFor(access: string | undefined, current = ""): [string, string][] {
  return Object.entries(MODE_TITLES).filter(([key]) => key === current || access === "read" || !READ_ONLY_MODES.includes(key));
}
export const STATUS_TITLES: Record<string, string> = {
  queued: "у черзі", running: "працює", approval: "чекає схвалення", idle: "готовий", error: "помилка", stopped: "зупинено", cancelled: "забрано з черги",
};

/** One line about a tool call, as a person reads it before deciding. */
export function describeTool(name: string, input: Row | undefined): string {
  const value = input || {};
  if (name === "AskUserQuestion") return agentQuestions(value).map((item) => item.header || item.question).join(" · ");
  for (const key of ["command", "file_path", "notebook_path", "url", "pattern", "query", "modulePath", "fqn", "description"]) {
    if (value[key]) {
      const text = String(value[key]);
      return text.length > 240 ? `${text.slice(0, 240)}…` : text;
    }
  }
  return name.startsWith("mcp__") ? name.split("__").slice(1).join(" · ") : "";
}

export function toolTitle(name: string): string {
  if (name === "AskUserQuestion") return "Питання агента";
  if (name.startsWith("mcp__")) {
    const [, server, tool] = name.split("__");
    return `${server}: ${tool}`;
  }
  return name;
}

export function transcript(events: Row[]): TranscriptItem[] {
  const items: TranscriptItem[] = [];
  const tools = new Map<string, Extract<TranscriptItem, { kind: "tool" }>>();
  const approvals = new Map<string, Extract<TranscriptItem, { kind: "tool" }>>();
  for (const event of events) {
    const data: Row = event.data || {};
    const base = { seq: event.seq, at: event.at };
    switch (event.kind) {
      case "user":
        if (data.queued) break; // 1.46.0: a queued message shows in the queue above the field; it enters the conversation when it starts
        items.push({ kind: "user", ...base, text: String(data.text || ""), mode: data.mode, ...(data.images?.length ? { images: data.images } : {}) });
        break;
      case "text": case "thinking": case "notice": case "error":
        items.push({ kind: event.kind, ...base, text: String(data.text ?? data.value ?? ""), sub: Boolean(data.parent) });
        break;
      case "tool_use": {
        const item = { kind: "tool" as const, ...base, id: String(data.id || ""), name: String(data.name || "?"), input: data.input || {}, sub: Boolean(data.parent) };
        tools.set(item.id, item);
        items.push(item);
        break;
      }
      case "tool_result": {
        const owner = tools.get(String(data.tool_use_id || ""));
        if (owner) owner.result = { text: String(data.content || ""), error: Boolean(data.is_error) };
        break;
      }
      case "denied": {
        const owner = tools.get(String(data.tool_use_id || ""));
        if (owner) owner.denied = String(data.rule || "");
        else items.push({ kind: "error", ...base, text: `${toolTitle(String(data.tool || ""))}: заборонено правилом ${data.rule}`, sub: false });
        break;
      }
      case "policy": { // 1.16.0: the permission engine of Aftertime allowed or denied the call by itself
        const owner = tools.get(String(data.tool_use_id || ""));
        if (owner) owner.policy = data;
        break;
      }
      case "approval_request": {
        const owner = tools.get(String(data.tool_use_id || ""));
        if (owner) approvals.set(String(data.id), owner);
        break;
      }
      case "approval": {
        const owner = approvals.get(String(data.id));
        if (owner) owner.decision = data;
        else items.push({ kind: "status", ...base, text: `${toolTitle(String(data.tool || ""))}: ${data.decision === "allow" ? "дозволено" : "відхилено"}${data.message ? ` - ${data.message}` : ""}` });
        break;
      }
      case "status":
        if (data.status === "running") items.push({ kind: "status", ...base, text: `Агент почав роботу${data.lock ? ` · ресурс ${data.lock}` : ""}` });
        else if (data.status === "stop_requested") items.push({ kind: "status", ...base, text: "Зупинку запитано" });
        else if (data.status === "interrupting") items.push({ kind: "status", ...base, text: `Агента перервано: ${data.why || ""}` });
        break;
      case "finish":
        items.push({ kind: "finish", ...base, status: String(data.status || ""), cost: Number(data.cost_usd || 0), turns: data.num_turns, error: data.error });
        break;
      case "system":
        if (data.subtype === "init") items.push({ kind: "system", ...base, data });
        break;
      default:
        break;
    }
  }
  return items;
}

/**
 * Blocks of the conversation (1.14.1): what the agent says stays a message, the work between (tool calls, thinking,
 * subagents' words) folds into one «actions» block, as in the Claude interface - a long session is read by its answers.
 */
export type TranscriptBlock =
  | { type: "item"; key: string; item: TranscriptItem }
  | { type: "activity"; key: string; items: TranscriptItem[]; tools: number; failed: number; names: string[]; last: TranscriptItem };

/** Questions of the agent (``AskUserQuestion``, 0.2.2) and the answers given: a part of the conversation, not of the work. */
export type AgentQuestion = { question: string; header: string; multiSelect: boolean; options: { label: string; description: string }[] };

export function agentQuestions(input: Row | undefined): AgentQuestion[] {
  return ((input?.questions || []) as Row[]).filter((item) => item && item.question).map((item) => ({
    question: String(item.question), header: String(item.header || ""), multiSelect: Boolean(item.multiSelect),
    options: ((item.options || []) as Row[]).map((option) => ({ label: String(option.label ?? ""), description: String(option.description || "") })),
  }));
}

/** The answer to one question as a line: labels of a multiple choice joined, own text as it is. */
export function answerText(value: unknown): string {
  return Array.isArray(value) ? value.map(String).join(", ") : value == null ? "" : String(value);
}

const isActivity = (item: TranscriptItem) =>
  (item.kind === "tool" && item.name !== "AskUserQuestion") || item.kind === "thinking" || ((item.kind === "text" || item.kind === "notice") && item.sub);

export function groupTranscript(items: TranscriptItem[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  let run: TranscriptItem[] = [];
  const close = () => {
    if (!run.length) return;
    const tools = run.filter((item): item is Extract<TranscriptItem, { kind: "tool" }> => item.kind === "tool");
    const names: string[] = [];
    for (const tool of tools) {
      const title = toolTitle(tool.name);
      if (!names.includes(title)) names.push(title);
    }
    const failed = tools.filter((tool) => tool.denied || tool.result?.error || tool.decision?.decision === "deny" || tool.policy?.decision === "deny").length;
    blocks.push({ type: "activity", key: `a${run[0].seq}`, items: run, tools: tools.length, failed, names, last: run[run.length - 1] });
    run = [];
  };
  for (const item of items) {
    if (isActivity(item)) { run.push(item); continue; }
    close();
    blocks.push({ type: "item", key: `i${item.seq}`, item });
  }
  close();
  return blocks;
}

/** «Claude Code 2.1 · model · 140 інструментів · MCP: edt» - servers that need sign-in are counted, not listed. */
export function systemLine(data: Row): { text: string; title: string } {
  const servers: Row[] = data.mcp_servers || [];
  const ready = servers.filter((server) => server.status === "connected").map((server) => String(server.name));
  const other = servers.length - ready.length;
  const parts = [`Claude Code ${data.claude_code_version || ""}`.trim(), String(data.model || ""), `інструментів ${data.tools ?? 0}`];
  if (servers.length) parts.push(`MCP: ${ready.join(", ") || "—"}${other ? ` (ще ${other} без підключення)` : ""}`);
  return { text: parts.filter(Boolean).join(" · "), title: servers.map((server) => `${server.name}: ${server.status}`).join("\n") };
}

/** 1.77.0: the currency the cost is shown in (settings «Валюта вартості» and «Курс» of the plugin «Агенти ШІ»); the costs
 * come in dollars and are multiplied by the rate. Set from the answers of the API that carry ``currency``. */
export type CostCurrency = { code: string; rate: number; symbol: string };
let costCurrency: CostCurrency = { code: "USD", rate: 1, symbol: "$" };
export function setCostCurrency(value?: Partial<CostCurrency> | null) {
  if (!value?.code) return;
  costCurrency = { code: String(value.code), rate: Number(value.rate) > 0 ? Number(value.rate) : 1, symbol: String(value.symbol || value.code) };
}
export const costCode = () => costCurrency.code;
/** Dollars in the chosen currency: «$1.234» or «51.20 ₴». ``digits`` - fixed decimals (default: 3 below 10, else 2). */
export const usd = (value: number, digits?: number) => {
  const amount = (value || 0) * costCurrency.rate;
  const text = amount.toFixed(digits ?? (amount >= 10 ? 2 : 3));
  return costCurrency.code === "USD" ? `$${text}` : `${text} ${costCurrency.symbol}`;
};
export const tokens = (value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)} млн` : value >= 1000 ? `${Math.round(value / 1000)} тис.` : String(value || 0);
