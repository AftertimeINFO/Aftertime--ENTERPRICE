import type { Row } from "../api";

/** Pure helpers of the «Задачі» view (devportal 0.3.0): the agent state of a task and the text of Bitrix24 BBCode. */

export type AgentState = "none" | "idle" | "done";
/** 1.19.0: `asking` - an agent stopped with a question or a permission request: the icon is red until a person answers. */
export type AgentMark = { state: AgentState; running: boolean; asking?: boolean };

const WORKING = new Set(["queued", "running"]);

/** The agent sessions by task, the newest first (the list comes ordered by `updated_at desc`). */
export function sessionsByTask(sessions: Row[]): Map<number, Row[]> {
  const found = new Map<number, Row[]>();
  for (const session of sessions) {
    const task = Number(session.task_id);
    if (!task || session.archived) continue;
    found.set(task, [...(found.get(task) || []), session]);
  }
  return found;
}

/**
 * The agent icon of a task: grey - no agent was made for it; blue - there is an agent and the task is still open;
 * green - the task is finished in Bitrix24. `running` - an agent works on the task now (the digits fall).
 */
export function agentMark(sessions: Row[] | undefined, taskOpen: boolean): AgentMark {
  if (!sessions?.length) return { state: "none", running: false };
  return { state: taskOpen ? "idle" : "done", running: sessions.some((session) => WORKING.has(String(session.status))),
    asking: sessions.some((session) => String(session.status) === "approval") };
}

export function agentMarkTitle(mark: AgentMark): string {
  if (mark.state === "none") return "Агента для задачі ще не створено - створити";
  if (mark.asking) return "Агент зупинився з питанням і чекає вашої відповіді - відкрити у вкладці";
  return `Агент задачі${mark.running ? " зараз працює" : ""} (задача ${mark.state === "done" ? "завершена" : "не завершена"}) - відкрити у вкладці`;
}

/** Bitrix24 descriptions and comments are BBCode: keeps the text and the link targets, drops the markup. */
export function bbText(value: string): string {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\[br\]/gi, "\n")
    .replace(/\[timestamp=(\d+)[^\]]*\]/gi, (_all, seconds: string) => new Date(Number(seconds) * 1000).toLocaleString("uk-UA",
      { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }))
    .replace(/\[\*\]/g, "\n• ")
    .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_all, href: string, text: string) => text.trim() && text.trim() !== href.trim() ? `${text} (${href})` : href)
    .replace(/\[(user|chat|disk file id)=[^\]]*\]([\s\S]*?)\[\/\1\]/gi, "$2")
    .replace(/\[disk file id=[^\]]*\]/gi, "[файл]")
    .replace(/\[\/?(b|i|u|s|p|quote|code|list|size|color|font|left|right|center|justify|table|tr|td|th|img|url|user|chat|icon|del|ins|sup|sub)(=[^\]]*)?\]/gi, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, "\"")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
