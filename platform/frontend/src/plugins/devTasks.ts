import type { Row } from "../api";

/** Pure helpers of the «Задачі» view (devportal 0.3.0): the agent state of a task and the text of Bitrix24 BBCode. */

export type AgentState = "none" | "idle" | "done";
/** 1.19.0: `asking` - an agent stopped with a question or a permission request: the icon is red until a person answers. */
/** 1.30.0: `waiting` - the turn of the agent is queued: `queue` (a runner, an account, a resource) - yellow, `limit` (the limit of Claude) - orange. */
export type AgentWait = "queue" | "limit";
/** 1.34.0: `finished` - the agent ended its turn and does nothing (status `idle`): the icon blinks until a person writes to it. */
/** 1.48.0: `control` - the task is closed but waits for «Затвердити» of the creator (Bitrix24 «Очікує на контроль»): the green icon blinks. */
export type AgentMark = { state: AgentState; running: boolean; asking?: boolean; waiting?: AgentWait; finished?: boolean; control?: boolean };

/** 1.48.0: Bitrix24 status 4 «Очікує на контроль» - closed by the agent's hook, not approved by the creator yet. */
export const TASK_CONTROL = 4;

const WORKING = new Set(["running"]);

/** What a queued session waits for (`wait` from the API; an older API without it - the queue). */
export function sessionWait(session: Row | undefined): AgentWait | undefined {
  if (!session || String(session.status) !== "queued") return undefined;
  return session.wait === "limit" ? "limit" : "queue";
}

/** The wait of several sessions: the queue is shown over the limit (it will start sooner). */
function waitOf(sessions: Row[]): AgentWait | undefined {
  const kinds = sessions.map(sessionWait).filter(Boolean);
  return kinds.includes("queue") ? "queue" : kinds[0];
}

export function waitTitle(wait?: AgentWait): string {
  return wait === "limit" ? "агент чекає відновлення ліміту Claude" : wait === "queue" ? "агент у черзі (чекає ранер, обліковий запис чи ресурс)" : "";
}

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
export function agentMark(sessions: Row[] | undefined, taskOpen: boolean, taskStatus?: number): AgentMark {
  if (!sessions?.length) return { state: "none", running: false };
  const mark: AgentMark = { state: taskOpen ? "idle" : "done", running: sessions.some((session) => WORKING.has(String(session.status))),
    asking: sessions.some((session) => String(session.status) === "approval"), waiting: waitOf(sessions),
    control: !taskOpen && Number(taskStatus) === TASK_CONTROL };
  // 1.34.0: nothing runs, asks or waits, and an agent of the open task ended its turn - it blinks
  if (taskOpen && !mark.running && !mark.asking && !mark.waiting && sessions.some((session) => String(session.status) === "idle")) mark.finished = true;
  return mark;
}

/** 1.34.0: the icon blinks only when nothing more urgent (a question, work, the queue) is shown. */
export function blinks(mark: AgentMark): boolean {
  return !!mark.finished && !mark.asking && !mark.running && !mark.waiting;
}

export function agentMarkTitle(mark: AgentMark): string {
  if (mark.state === "none") return "Агента для задачі ще не створено - створити";
  if (mark.asking) return "Агент зупинився з питанням і чекає вашої відповіді - відкрити у вкладці";
  if (!mark.running && mark.waiting) return `${waitTitle(mark.waiting).replace(/^а/, "А")} - відкрити у вкладці`;
  if (blinks(mark)) return "Агент завершив роботу і чекає наступного повідомлення - відкрити у вкладці";
  if (mark.control) return "Задачу закрито, чекає затвердження постановником у Bitrix24 - відкрити у вкладці";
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
