import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../api";
import { agentMark, agentMarkTitle, bbText, blinks, sessionsByTask, type AgentMark } from "./devTasks";
import { hours, pluginGet, pluginSend, type PluginViewProps } from "./pluginApi";
import { Avatar, CardSplitter, CardToggles, type CardView, type ExtraPart, keepView, ParamsPart, mergeOutbox, partTitle, PeoplePart, type ChatPerson, type SendOptions, storedView, TaskAttachments, TaskChat } from "./taskCard";
import { PluginPanel, usePluginPanels } from "./TaskPanels";
import { PersonCardHost, PersonLink } from "./personCard";
import { CompleteButton, StagePicker } from "./taskActions";

/** Plugin «Задачі Bitrix24» (devportal 0.1.0-0.3.0): read-only views of the tasks (the time by day - in «Статистика» since 0.13.0);
 * 0.3.0 - the task beside the list (description, comments), the agent icon of each task;
 * 0.4.0 - the card like in Bitrix24 (description / participants / parameters, the chat with a field to write). */

const TYPE_ORDER = ["incident", "change", "problem", "project", "other"];
const day = (value?: string | null) => value ? new Date(value).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";

function useLoad<T>(load: () => Promise<T>, onError: (message: string) => void) {
  const [data, setData] = useState<T | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const run = useCallback(() => {
    setBusy(true);
    setProblem("");
    load().then(setData).catch((error) => { setProblem(String(error.message || error)); onError(String(error.message || error)); }).finally(() => setBusy(false));
  }, [load, onError]);
  useEffect(() => { run(); }, [run]);
  return { data, busy, problem, run };
}

function NotConfigured({ problem, openSettings }: { problem: string; openSettings: () => void }) {
  if (!problem) return null;
  return <div className="plugin-problem">
    <b>Дані не отримано</b><span>{problem}</span>
    {/вебхук/i.test(problem) && <button onClick={openSettings}>Налаштувати плагін</button>}
  </div>;
}

/** Icon of the task agent (0.3.0): columns of «matrix» digits; grey / blue / green, falling while the agent works. */
export function MatrixIcon({ mark }: { mark: AgentMark }) {
  const columns = ["10110", "01101", "11010"];
  // 1.30.0: priority of the colour - a question (red), work (blue), the queue (yellow), the limit of Claude (orange)
  const wait = !mark.asking && !mark.running && mark.waiting ? `wait-${mark.waiting}` : "";
  // 1.34.0: the agent ended its turn and does nothing - the icon blinks
  // 1.48.0: the task waits for «Затвердити» of the creator - the green icon blinks (slower than «агент завершив»)
  const control = mark.control && !mark.asking && !mark.running && !mark.waiting ? "control" : "";
  return <span className={`matrix-icon ${mark.state} ${mark.running ? "running" : ""} ${mark.asking ? "asking" : ""} ${wait} ${blinks(mark) ? "finished" : ""} ${control}`} aria-hidden="true">
    {columns.map((digits, index) => <i key={index} style={{ animationDelay: `${-index * 0.37}s` }}>{digits + digits}</i>)}
  </span>;
}

function B24Link({ url }: { url: string }) {
  return <a className="b24-link" href={url} target="_blank" rel="noreferrer" title="Відкрити в Bitrix24" aria-label="Відкрити в Bitrix24"
    onClick={(event) => event.stopPropagation()}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </a>;
}

const clock = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 3600)}:${String(Math.floor(total / 60) % 60).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** 0.18.0: the buttons of the timer shown now, by task - a card of the same task still visible (the list and the tab of
 * its agent) keeps the timer going when another one is hidden. */
const timerButtons = new Map<number, Set<HTMLElement>>();
const visible = (element: HTMLElement) => element.isConnected && !element.closest("[hidden]");

/** 0.17.0 (Aftertime 1.71.0): the button of the timer of Bitrix24 itself right of the number of the task - the same as
 * «Почати» / «Пауза» of the card of Bitrix24 (tasks.v2.Task.Tracking.Timer.start / .stop): Bitrix24 moves the task «У роботу»,
 * writes the entry of time when stopped and stops the timer of another task. The state is read again every 30 s. */
function TaskTimer({ taskId, get, onError, onChanged }: { taskId: number; get: PluginViewProps["get"]; onError: (message: string) => void; onChanged: () => void }) {
  const send = useMemo(() => pluginSend("devportal"), []);
  const [state, setState] = useState<Row | null>(null), [busy, setBusy] = useState(false), [now, setNow] = useState(Date.now());
  const [skew, setSkew] = useState(0);
  const take = (row: Row) => { setState(row); if (row?.now) setSkew(Date.now() - new Date(row.now).getTime()); };
  // 0.18.0 (Aftertime 1.72.0): a running timer stops when the tab of Aftertime with this card is switched away (the page
  // gets «hidden»), when the tab or the card is closed or another task is chosen - unless the same task is still shown.
  const button = useRef<HTMLButtonElement>(null), running = useRef(false);
  running.current = Boolean(state?.running);
  const stopAway = useCallback((reason: string) => {
    if (!running.current) return;
    const others = [...(timerButtons.get(taskId) || [])].filter((item) => item !== button.current && visible(item));
    if (others.length) return;
    running.current = false;
    send(`/tasks/${taskId}/timer/stop`, {}).then((row: Row) => { take(row); onChanged(); })
      .catch((error) => onError(`Таймер Bitrix24 не зупинено (${reason}): ${String((error as Error)?.message || error)}`));
  }, [send, taskId, onChanged, onError]);
  const stopRef = useRef(stopAway);
  stopRef.current = stopAway;
  useEffect(() => {
    const element = button.current;
    if (!element) return;
    const set = timerButtons.get(taskId) || new Set<HTMLElement>();
    set.add(element);
    timerButtons.set(taskId, set);
    const page = element.closest(".app-tab-page, .main-tab-page") as HTMLElement | null;
    const watch = page ? new MutationObserver(() => { if (page.hidden) stopRef.current("вкладку перемкнуто"); }) : null;
    watch?.observe(page as HTMLElement, { attributes: true, attributeFilter: ["hidden"] });
    return () => {
      watch?.disconnect();
      set.delete(element);
      if (!set.size) timerButtons.delete(taskId);
      stopRef.current("картку чи вкладку закрито");
    };
  }, [taskId]);
  useEffect(() => {
    let alive = true;
    const pull = () => get<Row>(`/tasks/${taskId}/timer`).then((row) => { if (alive) take(row); }).catch(() => undefined);
    pull();
    const timer = window.setInterval(pull, 30000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [get, taskId]);
  useEffect(() => {
    if (!state?.running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state?.running]);
  const elapsed = state?.running && state.started_at ? Number(state.seconds || 0) + (now - skew - new Date(state.started_at).getTime()) / 1000 : 0;
  // 1.85.0: the error of the timer beside the button (not only in the common line), gone after a while
  const [failure, setFailure] = useState("");
  useEffect(() => { if (!failure) return; const timer = window.setTimeout(() => setFailure(""), 9000); return () => window.clearTimeout(timer); }, [failure]);
  const click = () => {
    if (!state || busy) return;
    // a timer that cannot start: the start switches the tracking on (when the rights allow), else the reason beside
    if (!state.running && !state.allowed && !state.can_enable) { setFailure(String(state.reason || "Облік часу недоступний")); return; }
    setBusy(true);
    setFailure("");
    send(`/tasks/${taskId}/timer/${state.running ? "stop" : "start"}`, {})
      .then((row: Row) => { take(row); onChanged(); })
      .catch((reason) => { setFailure(String((reason as Error)?.message || reason)); get<Row>(`/tasks/${taskId}/timer`).then(take).catch(() => undefined); })
      .finally(() => setBusy(false));
  };
  const title = !state ? "Таймер Bitrix24" : !state.allowed && !state.running ? String(state.reason || "Облік часу недоступний")
    : state.running ? `Таймер Bitrix24 іде з ${new Date(state.started_at).toLocaleTimeString("uk-UA")} - зупинити (час запише Bitrix24); зупиниться й сам, якщо перемкнути чи закрити вкладку`
      : "Запустити таймер Bitrix24 (задача перейде «У роботу»; таймер іншої задачі Bitrix24 зупинить сам)";
  return <span className="task-timer-wrap"><button ref={button} className={`task-timer ${state?.running ? "running" : ""} ${state && !state.allowed && !state.running ? "off" : ""}`} disabled={!state || busy}
    onClick={click} title={title} aria-label={title}>
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">{state?.running
      ? <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
      : <path d="M5 3.2v9.6L13 8z" fill="currentColor" />}</svg>
    {state?.running && <span>{clock(elapsed)}</span>}
  </button>{failure && <span className="task-timer-error" role="alert" onClick={() => setFailure("")} title="Закрити">{failure}</span>}</span>;
}

/** 0.20.0: the columns of the list - sort (a click on the title; again - the other way) and filter (the row under the
 * titles); kept in this browser. */
type ColumnKey = "id" | "name" | "stage" | "status" | "deadline" | "time" | "responsible";
type ListView = { sort: ColumnKey | ""; desc: boolean; filters: Partial<Record<ColumnKey, string>> };
const LIST_STORE = "aftertime.devtasks.list";
const loadListView = (): ListView => {
  try { return { sort: "", desc: false, filters: {}, ...JSON.parse(window.localStorage.getItem(LIST_STORE) || "{}") }; } catch { return { sort: "", desc: false, filters: {} }; }
};
const COLUMNS: { key: ColumnKey; title: string; wide?: boolean }[] = [
  { key: "id", title: "№" }, { key: "name", title: "Задача" }, { key: "stage", title: "Стадія" }, { key: "status", title: "Статус", wide: true },
  { key: "deadline", title: "Дедлайн" }, { key: "time", title: "Час", wide: true }, { key: "responsible", title: "Виконавець", wide: true },
];
const WEEK = 7 * 24 * 3600 * 1000;
const sortValue = (task: Row, key: ColumnKey): string | number => {
  switch (key) {
    case "id": return Number(task.id) || 0;
    case "name": return String(task.name || "").toLowerCase();
    case "stage": return String(task.stage || "").toLowerCase();
    case "status": return String(task.status_title || "").toLowerCase();
    case "deadline": return task.deadline ? new Date(task.deadline).getTime() : Number.MAX_SAFE_INTEGER;
    case "time": return Number(task.time_spent_seconds) || 0;
    case "responsible": return String(task.responsible || "").toLowerCase();
  }
};
const passes = (task: Row, key: ColumnKey, value: string, now: number): boolean => {
  if (!value) return true;
  switch (key) {
    case "id": return String(task.id).includes(value.trim());
    case "name": return `${task.title || ""} ${task.name || ""}`.toLowerCase().includes(value.trim().toLowerCase());
    case "stage": return (task.stage || "—") === value;
    case "status": return String(task.status_title || "") === value;
    case "responsible": return String(task.responsible || task.responsible_id || "—") === value;
    case "deadline": {
      const at = task.deadline ? new Date(task.deadline).getTime() : null;
      if (value === "overdue") return Boolean(task.overdue);
      if (value === "week") return at !== null && at - now <= WEEK;
      if (value === "none") return at === null;
      return true;
    }
    case "time": return value === "yes" ? Number(task.time_spent_seconds) > 0 : value === "no" ? !Number(task.time_spent_seconds) : true;
  }
};

/** 1.108.0 (AftertimeINFO/Aftertime--ENTERPRICE#4): the column «і» - the problem of a task (now: the task of an agent that
 * Bitrix24 no longer has); a click opens the ways to fix it: delete the task (its agents go to the archive) or bind the
 * agents to another task and delete this one. */
function TaskIssue({ task, problem, others, onFixed, onError }: {
  task: Row; problem: Row; others: Row[]; onFixed: () => void; onError: (message: string) => void;
}) {
  const [open, setOpen] = useState(false), [mode, setMode] = useState<"" | "rebind">(""), [target, setTarget] = useState(""), [busy, setBusy] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open]);
  const sessions: Row[] = problem.sessions || [];
  const agentsText = sessions.map((item) => `«${item.title}»`).join(", ") || "немає";
  const resolve = (body: Row) => {
    setBusy(true);
    pluginSend("agents")(`/task-problems/${task.id}/resolve`, body)
      .then(() => { setOpen(false); onFixed(); })
      .catch((error) => onError(String((error as Error)?.message || error)))
      .finally(() => setBusy(false));
  };
  const remove = () => {
    if (!window.confirm(`Видалити задачу #${task.id} з Aftertime?\n\nАгентів (${agentsText}) буде перенесено в архів - їх можна повернути з «Архіву». У Bitrix24 нічого не змінюється.`)) return;
    resolve({ action: "delete" });
  };
  const rebind = () => {
    const number = target.trim();
    if (!/^\d+$/.test(number)) { onError("Вкажіть номер задачі, до якої прив'язати агента"); return; }
    if (!window.confirm(`Прив'язати агентів (${agentsText}) до задачі #${number} і видалити задачу #${task.id} з Aftertime?`)) return;
    resolve({ action: "rebind", target: Number(number) });
  };
  return <span className="task-issue" ref={box} onClick={(event) => event.stopPropagation()}>
    <button type="button" className="task-issue-btn" title={`${problem.problem} - клік: як виправити`} aria-label={`Помилка задачі ${task.id}: ${problem.problem}`}
      aria-expanded={open} onClick={() => { setOpen(!open); setMode(""); }}>!</button>
    {open && <div className="task-issue-pop" role="dialog" aria-label={`Виправлення задачі ${task.id}`}>
      <p className="task-issue-text">{problem.problem}.</p>
      <p className="plugin-note">Агенти: {agentsText}</p>
      {mode !== "rebind" ? <div className="task-issue-actions">
        <button type="button" disabled={busy} onClick={remove} title="Задача зникне зі списку; агенти - в архів (повернути можна)">Видалити задачу</button>
        <button type="button" disabled={busy} onClick={() => setMode("rebind")} title="Агент продовжить роботу в іншій задачі; ця задача зникне зі списку">Прив'язати до іншої задачі і видалити</button>
      </div> : <div className="task-issue-actions">
        <select aria-label="Задача, до якої прив'язати агента" value={others.some((item) => String(item.id) === target) ? target : ""}
          onChange={(event) => setTarget(event.target.value)}>
          <option value="">— задача зі списку —</option>
          {others.map((item) => <option key={item.id} value={String(item.id)}>#{item.id} {item.name}</option>)}
        </select>
        <input inputMode="numeric" placeholder="або № задачі" aria-label="Номер задачі" value={target} onChange={(event) => setTarget(event.target.value.replace(/\D/g, ""))} />
        <button type="button" className="primary" disabled={busy || !target} onClick={rebind}>{busy ? "…" : "Прив'язати і видалити"}</button>
        <button type="button" disabled={busy} onClick={() => setMode("")}>Назад</button>
      </div>}
    </div>}
  </span>;
}

/** 1.108.0: the problems of the tasks of the agents (plugin «Агенти ШІ»), read every minute. */
function useTaskProblems(enabled: boolean, refresh: number): { items: Map<number, Row>; reload: () => void } {
  const [items, setItems] = useState<Map<number, Row>>(new Map()), [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const pull = (fresh: boolean) => pluginGet("agents")<Row>(`/task-problems${fresh ? "?refresh=true" : ""}`)
      .then((row) => { if (alive && row) setItems(new Map(((row.items || []) as Row[]).map((item) => [Number(item.task_id), item]))); }).catch(() => undefined);
    pull(Boolean(refresh || tick));
    const timer = window.setInterval(() => pull(false), 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [enabled, refresh, tick]);
  return { items, reload: () => setTick(Date.now()) };
}

/** 0.20.0: a stage or a status in its color (set in «Налаштування → Плагіни → Задачі Bitrix24 → Кольори»). */
function Chip({ text, color }: { text?: string; color?: string }) {
  if (!text) return <span className="muted">—</span>;
  return <span className="dev-chip" style={color ? { ["--chip" as string]: color } : undefined}>{text}</span>;
}

export function DevTasksView({ get, onError, openSettings, openPlugin, openTab }: PluginViewProps) {
  const [scope, setScope] = useState<"open" | "all">("open"), [refresh, setRefresh] = useState(0);
  const [type, setType] = useState(""), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<ListView>(loadListView);
  const changeView = (next: ListView) => { setView(next); try { window.localStorage.setItem(LIST_STORE, JSON.stringify(next)); } catch { /* not kept: fine */ } };
  const sortBy = (key: ColumnKey) => changeView({ ...view, sort: view.sort === key && view.desc ? "" : key, desc: view.sort === key ? !view.desc : false });
  const filterBy = (key: ColumnKey, value: string) => changeView({ ...view, filters: { ...view.filters, [key]: value } });
  const [openFilter, setOpenFilter] = useState<ColumnKey | null>(null);
  useEffect(() => {
    if (!openFilter) return;
    const close = (event: Event) => { if (!(event.target as HTMLElement)?.closest?.(".dev-filter-pop, .dev-filter-btn")) setOpenFilter(null); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpenFilter(null); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [openFilter]);
  const load = useCallback(() => get<Row>(`/tasks?scope=${scope}${refresh ? "&refresh=true" : ""}`), [get, scope, refresh]);
  const { data, busy, problem } = useLoad(load, onError);
  const agents = useAgentSessions(Boolean(openPlugin));
  const problems = useTaskProblems(Boolean(openPlugin), refresh);
  const [changed, setChanged] = useState<Record<string, Row>>({});
  useEffect(() => { setChanged({}); }, [data]);
  const tasks: Row[] = useMemo(() => (data?.tasks || []).map((task: Row) => changed[task.id] ? { ...task, ...changed[task.id] } : task), [data, changed]);
  // 1.108.0: a task of an agent that Bitrix24 no longer has is not in the list - it is shown in a group of its own on top
  const missing: Row[] = useMemo(() => [...problems.items.values()].filter((item) => !tasks.some((task) => Number(task.id) === Number(item.task_id)))
    .map((item) => ({ id: Number(item.task_id), name: item.title, title: item.title, url: item.url, open: true, missing: true })), [problems.items, tasks]);
  const colorOf = useMemo(() => {
    const stageColors = new Map<string, string>(((data?.colors?.stages || []) as Row[]).map((item) => [item.title, item.color]));
    const statusColors = new Map<string, string>(((data?.colors?.statuses || []) as Row[]).map((item) => [String(item.key), item.color]));
    return { stage: (task: Row) => stageColors.get(task.stage), status: (task: Row) => statusColors.get(String(task.status_code ?? task.status)) };
  }, [data?.colors]);
  const options = useMemo(() => ({
    stage: [...new Set(tasks.map((task) => task.stage || "—"))].sort(),
    status: [...new Set(tasks.map((task) => String(task.status_title || "")))].filter(Boolean).sort(),
    responsible: [...new Set(tasks.map((task) => String(task.responsible || task.responsible_id || "—")))].sort(),
  }), [tasks]);
  const now = Date.now();
  const filtered = tasks.filter((task) => (!type || task.type === type)
    && (!query || `${task.id} ${task.title}`.toLowerCase().includes(query.toLowerCase()))
    && COLUMNS.every((column) => passes(task, column.key, view.filters[column.key] || "", now)));
  const shown = view.sort ? [...filtered].sort((a, b) => {
    const left = sortValue(a, view.sort as ColumnKey), right = sortValue(b, view.sort as ColumnKey);
    const order = left < right ? -1 : left > right ? 1 : 0;
    return view.desc ? -order : order;
  }) : filtered;
  const filtersOn = Object.values(view.filters).some(Boolean);
  const types: Row = data?.types || {};
  const current = tasks.find((task) => task.id === selected) || null;
  const source = data?.integration?.title || "Bitrix24";
  const openAgent = (task: Row) => {
    const own = agents.get(Number(task.id));
    if (own?.length && openTab) openTab({ kind: "agent", sessionId: String(own[0].id), title: `#${task.id} ${own[0].title || task.name}` });
    // 1.29.0: a task without an agent - the settings of the new agent in a tab of their own, the list stays
    else if (openTab) openTab({ kind: "agent-new", taskId: String(task.id), title: task.name });
    else openPlugin?.("agents", "sessions", { task_id: task.id, title: task.name });
  };
  const agentButton = (task: Row) => {
    const mark = agentMark(agents.get(Number(task.id)), Boolean(task.open), Number(task.status));
    return <button className="agent-icon" title={agentMarkTitle(mark)} aria-label={agentMarkTitle(mark)}
      onClick={(event) => { event.stopPropagation(); openAgent(task); }}><MatrixIcon mark={mark} /></button>;
  };
  // 0.20.0: the types, their order and colors - «Налаштування → Задачі»
  const typeOrder: string[] = data?.type_order || TYPE_ORDER;
  const typeColors: Row = data?.type_colors || {};
  const typeStyle = (key: string) => typeColors[key] ? { ["--type" as string]: typeColors[key] } : undefined;
  const groups = typeOrder.filter((key) => shown.some((task) => task.type === key));
  // 0.20.1: the filter of a column - a funnel in its title (no extra row): a click opens the field under the title,
  // a set filter lights the funnel and shows its value in the hint; Esc or a click elsewhere closes the field
  const filterControl = (key: ColumnKey) => {
    const value = view.filters[key] || "";
    const set = (next: string) => filterBy(key, next);
    const select = (items: [string, string][]) => <select autoFocus aria-label={`Фільтр: ${COLUMNS.find((c) => c.key === key)?.title}`} value={value}
      onChange={(event) => { set(event.target.value); setOpenFilter(null); }}>
      <option value="">усі</option>{items.map(([item, title]) => <option key={item} value={item}>{title}</option>)}</select>;
    switch (key) {
      case "id": case "name": return <input autoFocus aria-label="Фільтр" placeholder={key === "id" ? "№ містить…" : "назва містить…"} value={value}
        onChange={(event) => set(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") setOpenFilter(null); }} />;
      case "stage": case "status": case "responsible": return select(options[key].map((item) => [item, item]));
      case "deadline": return select([["overdue", "прострочені"], ["week", "до 7 днів"], ["none", "без дедлайну"]]);
      case "time": return select([["yes", "з часом"], ["no", "без часу"]]);
    }
  };
  const filterTitle = (key: ColumnKey) => {
    const value = view.filters[key] || "";
    const named: Record<string, string> = { overdue: "прострочені", week: "до 7 днів", none: "без дедлайну", yes: "з часом", no: "без часу" };
    return value ? `Фільтр: ${named[value] || value} (клік - змінити)` : "Фільтр колонки";
  };
  const head = (withFilters: boolean) => <thead>
    <tr>{openPlugin && <th className="agent-col" title="Агент задачі" />}
      {COLUMNS.map((column) => <Fragment key={column.key}>{column.key === "name" && <th className="issue-col" title="Помилки задачі: клік по «!» у рядку - як виправити">і</th>}<th className={`sortable ${column.wide ? "wide" : ""} ${view.sort === column.key ? "sorted" : ""} ${view.filters[column.key] ? "filtered" : ""}`}
        aria-sort={view.sort === column.key ? (view.desc ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => sortBy(column.key)} title="Сортувати (ще раз - навпаки, утретє - як було)">
          {column.title}<i aria-hidden="true">{view.sort === column.key ? (view.desc ? "▼" : "▲") : "↕"}</i></button>
        {withFilters && <button type="button" className={`dev-filter-btn ${view.filters[column.key] ? "on" : ""}`} title={filterTitle(column.key)} aria-label={filterTitle(column.key)}
          onClick={(event) => { event.stopPropagation(); setOpenFilter(openFilter === column.key ? null : column.key); }}>
          <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><path d="M2 3h12l-4.6 5.4V13l-2.8 1.3V8.4z" fill={view.filters[column.key] ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </button>}
        {withFilters && view.filters[column.key] && <button type="button" className="dev-filter-clear" title="Прибрати фільтр" aria-label="Прибрати фільтр"
          onClick={(event) => { event.stopPropagation(); filterBy(column.key, ""); }}>✕</button>}
        {withFilters && openFilter === column.key && <div className="dev-filter-pop" onClick={(event) => event.stopPropagation()}>{filterControl(column.key)}</div>}
      </th></Fragment>)}</tr>
  </thead>;
  const columnCount = (openPlugin ? 1 : 0) + 1 + COLUMNS.length; // the agent, «і», the columns
  const issueCell = (task: Row) => {
    const problem = problems.items.get(Number(task.id));
    return <td className="issue-col">{problem
      ? <TaskIssue task={task} problem={problem} others={tasks.filter((item) => Number(item.id) !== Number(task.id))} onError={onError}
          onFixed={() => { problems.reload(); setRefresh(Date.now()); }} />
      : null}</td>;
  };
  return <PersonCardHost><div className={`plugin-view dev-tasks ${current ? "split" : ""}`}>
    <div className="dev-tasks-list">
      <div className="plugin-toolbar">
        <div className="plugin-chips">
          <button className={!type ? "active" : ""} onClick={() => setType("")}>Усі <em>{tasks.length}</em></button>
          {(data?.type_order || TYPE_ORDER).filter((key: string) => types[key] && (data?.counts?.[key] || key !== "other")).map((key: string) => <button key={key}
            className={`type-${key} ${type === key ? "active" : ""}`} style={data?.type_colors?.[key] ? { ["--type" as string]: data.type_colors[key] } : undefined}
            onClick={() => setType(type === key ? "" : key)}>{types[key]} <em>{data?.counts?.[key] || 0}</em></button>)}
        </div>
        <select aria-label="Які задачі" value={scope} onChange={(event) => setScope(event.target.value as "open" | "all")}>
          <option value="open">Відкриті</option>
          <option value="all">Відкриті й змінені за період ({data?.days || "…"} дн.)</option>
        </select>
        <input type="search" placeholder="Пошук: номер або назва" value={query} onChange={(event) => setQuery(event.target.value)} />
        {filtersOn && <button onClick={() => changeView({ ...view, filters: {} })} title="Скинути фільтри колонок">Скинути фільтри</button>}
        <button disabled={busy} onClick={() => setRefresh(Date.now())}>{busy ? "Завантаження…" : `Оновити з ${source}`}</button>
      </div>
      <NotConfigured problem={problem} openSettings={openSettings} />
      {data?.stale && <p className="plugin-problem"><b>{source} недоступний</b><span>{data.problem} · показано задачі, збережені в Aftertime {data.fetched_at ? new Date(data.fetched_at).toLocaleString("uk-UA") : ""}</span></p>}
      {data && <p className="plugin-note">Задачі зберігаються в Aftertime · модуль інтеграції: {source} · синхронізовано {data.fetched_at ? new Date(data.fetched_at).toLocaleTimeString("uk-UA") : "—"} · показано {shown.length} з {tasks.length} · клік по рядку - картка задачі, по виконавцю - картка людини</p>}
      {/* 1.108.1: one table for all the groups - the columns keep their width from group to group; a group is a compact
          row of its own inside the table (the title, the count), the head of the columns is one, on top */}
      {(missing.length > 0 || groups.length > 0) && <table className="dev-table dev-table-grouped">
        {head(true)}
        {missing.length > 0 && <tbody className="dev-group-body">
          <tr className="dev-group-row type-problems"><th colSpan={columnCount}>Потребують виправлення <em>{missing.length}</em></th></tr>
          {missing.map((task) => <tr key={task.id} className="missing">
            {openPlugin && <td className="agent-col">{agentButton(task)}</td>}
            <td className="task-no"><span>{task.id}</span></td>
            {issueCell(task)}
            <td title={task.title}>{task.name}</td>
            <td colSpan={COLUMNS.length - 2} className="muted">немає в {source}</td>
          </tr>)}
        </tbody>}
        {groups.map((key) => <tbody className="dev-group-body" key={key}>
          <tr className={`dev-group-row type-${key}`} style={typeStyle(key)}><th colSpan={columnCount}>{types[key] || key} <em>{shown.filter((task) => task.type === key).length}</em></th></tr>
          {shown.filter((task) => task.type === key).map((task) => <tr key={task.id}
            className={`${task.overdue ? "overdue" : ""} ${task.id === selected ? "selected" : ""} clickable`}
            onClick={() => setSelected(task.id === selected ? null : task.id)}>
            {openPlugin && <td className="agent-col">{agentButton(task)}</td>}
            <td className="task-no"><span>{task.id}</span><B24Link url={task.url} /></td>
            {issueCell(task)}
            <td title={task.title}>{task.name}</td>
            <td><StagePicker task={task} color={colorOf.stage(task)} onMoved={(stage) => setChanged({ ...changed, [task.id]: { stage: stage.stage, stage_id: stage.stage_id } })} /></td>
            <td className="wide"><Chip text={task.status_title} color={colorOf.status(task)} /></td>
            <td className={task.overdue ? "late" : ""}>{day(task.deadline)}{task.overdue ? " · прострочено" : ""}</td>
            <td className="wide">{task.time_spent_seconds ? hours(task.time_spent_seconds) : <span className="muted">—</span>}</td>
            <td className="wide dev-person">{task.responsible_id
              ? <PersonLink id={Number(task.responsible_id)} hint={{ name: task.responsible, icon: task.responsible_icon }} className="dev-person-link">
                  <Avatar name={task.responsible || "?"} icon={task.responsible_icon} id={task.responsible_id} size={22} /><span>{task.responsible || task.responsible_id}</span>
                </PersonLink>
              : "—"}</td>
          </tr>)}
        </tbody>)}
      </table>}
      {data && !shown.length && <>
        {tasks.length > 0 && !missing.length && <table className="dev-table">{head(true)}</table>}
        <p className="plugin-note">Задач за цими умовами немає.</p>
      </>}
    </div>
    {current && <TaskDetail key={current.id} task={current} get={get} onError={onError} onClose={() => setSelected(null)}
      agent={openPlugin ? agentButton(current) : null} colors={data?.colors}
      onChanged={(patch) => setChanged({ ...changed, [current.id]: { ...(changed[current.id] || {}), ...patch } })} />}
  </div></PersonCardHost>;
}

/** Agent sessions of the tasks, refreshed every 10 s; empty when the plugin «Агенти ШІ» is off. */
function useAgentSessions(enabled: boolean): Map<number, Row[]> {
  const [found, setFound] = useState<Map<number, Row[]>>(new Map());
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const agentsGet = pluginGet("agents");
    const pull = () => agentsGet<Row[]>("/sessions?limit=500").then((rows) => { if (alive) setFound(sessionsByTask(rows || [])); }).catch(() => undefined);
    pull();
    const timer = window.setInterval(pull, 10000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [enabled]);
  return found;
}

const when = (value?: string | null) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

/** The task beside the list (0.4.0 - like the card of Bitrix24): on top the parts of the information chosen by the
 * toggles (description, participants, parameters - at most two at once), the chat of the task always at the bottom
 * with a resizable border and a field to write. Only the messages a person sends are written to Bitrix24. */
export function TaskDetail({ task, get, onError, onClose, agent, closeTitle = "Закрити", colors, onChanged }: {
  task: Row; get: PluginViewProps["get"]; onError: (message: string) => void; onClose?: () => void; agent?: ReactNode; closeTitle?: string; colors?: Row;
  onChanged?: (patch: Row) => void;
}) {
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(() => get<Row>(`/tasks/${task.id}${refresh ? "?refresh=true" : ""}`), [get, task.id, refresh]);
  const { data, busy, problem } = useLoad(load, onError);
  const [view, setView] = useState<CardView>(storedView);
  const changeView = (next: CardView) => { setView(next); keepView(next); };
  const send = useMemo(() => pluginSend("devportal"), []);
  const info: Row = data || task;
  // 0.7.0: the messages written here with their ticks (read apart too: they are shown while Bitrix24 is down);
  // while one is not in Bitrix24 its status is asked every 10 s
  const [outbox, setOutbox] = useState<Row[] | null>(null);
  useEffect(() => {
    let alive = true;
    get<Row[]>(`/tasks/${task.id}/outbox`).then((rows) => { if (alive && rows) setOutbox(rows); }).catch(() => undefined);
    return () => { alive = false; };
  }, [get, task.id]);
  useEffect(() => { if (data?.outbox) setOutbox(null); }, [data]);
  const shownOutbox: Row[] = outbox ?? data?.outbox ?? [];
  const waiting = shownOutbox.filter((item) => item.status !== "synced").map((item) => item.key).join(",");
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    const timer = window.setInterval(() => {
      get<Row[]>(`/tasks/${task.id}/outbox`).then((rows) => {
        if (!alive || !rows) return;
        setOutbox(rows);
        if (waiting.split(",").some((key) => rows.find((row) => row.key === key)?.status === "synced")) setRefresh(Date.now());
      }).catch(() => undefined);
    }, 10000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [waiting, get, task.id]);
  const keep = (item: Row) => setOutbox([...shownOutbox.filter((row) => row.key !== item.key), item]);
  const retry = (key: string) => send(`/outbox/${encodeURIComponent(key)}/retry`, {})
    .then((item: Row) => { keep(item); if (item?.status === "synced") setRefresh(Date.now()); })
    .catch((reason: unknown) => onError(String((reason as Error)?.message || reason)));
  // 0.11.0: a reply goes with the quote of the message (made by the API as Bitrix24 writes it)
  const write = (text: string, options?: SendOptions) => send(`/tasks/${task.id}/comments`, { text, ...(options?.reply
    ? { reply: { id: options.reply.id, author: options.reply.author, date: options.reply.date, text: options.reply.text }, chat_id: data?.chat_id || 0 } : {}) })
    .then((result: Row) => { if (result?.outbox) keep(result.outbox); if (result?.status === "synced") setRefresh(Date.now()); });
  // 0.11.0: one's own message changed - in Bitrix24, or in the outbox while it is not there yet
  const edit = (item: Row, text: string) => send(`/tasks/${task.id}/comments/${encodeURIComponent(String(item.id))}`,
    { text, where: data?.comments_source === "comments" ? "comments" : "chat" }, "PATCH")
    .then((result: Row) => { if (result?.outbox) keep(result.outbox); if (result?.status === "synced") setRefresh(Date.now()); });
  // 0.12.0: one's own message deleted - in Bitrix24, or taken out of the outbox while it is not there yet
  const remove = (item: Row) => send(`/tasks/${task.id}/comments/${encodeURIComponent(String(item.id))}?where=${data?.comments_source === "comments" ? "comments" : "chat"}`, undefined, "DELETE")
    .then(() => { if (item.outbox) setOutbox(shownOutbox.filter((row) => row.key !== item.outbox.key)); setRefresh(Date.now()); });
  const findPeople = useCallback((query: string) => get<ChatPerson[]>(`/people?q=${encodeURIComponent(query)}`), [get]);
  const team: Row = data?.participants || {};
  const people: ChatPerson[] = [team.creator, team.responsible, ...(team.accomplices || []), ...(team.auditors || [])]
    .filter((item: Row | undefined) => item?.id).map((item: Row) => ({ id: Number(item.id), name: String(item.name || ""), icon: item.icon, position: item.position }));
  const comments: Row[] = mergeOutbox(data?.comments || [], shownOutbox);
  const description = data ? bbText(data.description) : "";
  // 1.25.0: every panel of a plugin (extension point taskPanels, e.g. «Макет») is a part of the card with its toggle on top
  // 1.38.2: only plugins that give a part of the card (the mockup lives in the agent session, not here)
  const panels = usePluginPanels().filter((panel) => panel.Panel);
  const extras: ExtraPart[] = panels.map((panel) => ({ part: `plugin:${panel.id}`, label: panel.label, title: panel.title }));
  const shownParts = view.info.filter((part) => !part.startsWith("plugin:") || extras.some((extra) => extra.part === part));
  const parts = shownParts.map((part) => <section key={part} className={`task-card-part part-${part.replace(":", "-")}`} aria-label={partTitle(part, extras)}>
    <h4>{partTitle(part, extras)}</h4>
    <div className="task-card-part-body">
      {part === "description" && (!data ? <p className="plugin-note">Завантаження…</p> : description ? <div className="dev-task-text">{description}</div> : <p className="plugin-note">У задачі немає опису.</p>)}
      {part === "attachments" && (!data ? <p className="plugin-note">Завантаження…</p> : <TaskAttachments taskId={task.id} items={data.attachments} problem={data.attachments_problem} />)}
      {part === "people" && <PeoplePart people={data?.participants} />}
      {part === "params" && (data ? <ParamsPart info={info} /> : <p className="plugin-note">Завантаження…</p>)}
      {part.startsWith("plugin:") && <PluginPanel id={part.slice("plugin:".length)} task={{ ...task, title: info.name || info.title }} onError={onError} />}
    </div>
  </section>);
  const both = parts.length > 0 && view.chat;
  const rows = both ? `minmax(60px, ${view.split}fr) 6px minmax(120px, ${1 - view.split}fr)` : "minmax(0, 1fr)";
  return <PersonCardHost><aside className="dev-task-detail task-card" aria-label={`Задача ${task.id}`}>
    <header>
      {agent}
      <b className="task-no">#{task.id}</b>
      {(task.url || data?.url) && <B24Link url={task.url || data?.url} />}
      <TaskTimer taskId={Number(task.id)} get={get} onError={onError} onChanged={() => setRefresh(Date.now())} />
      <CompleteButton task={{ ...task, ...info }} onDone={(row) => { onChanged?.({ status: row.status, status_code: row.status_code, status_title: row.status_title, open: false }); setRefresh(Date.now()); }} />
      <span className="spacer" />
      <CardToggles view={view} onView={changeView} extras={extras} counts={{ attachments: data?.attachments?.length || 0 }} />
      <button className="link" disabled={busy} onClick={() => setRefresh(Date.now())} title="Перечитати з Bitrix24" aria-label="Перечитати з Bitrix24">{busy ? "…" : "↻"}</button>
      {onClose && <button className="link close" onClick={onClose} title={closeTitle} aria-label={closeTitle}>✕</button>}
    </header>
    <h3 title={info.title}>{info.name}</h3>
    <p className="dev-task-meta">
      {/* 0.20.0: the stage and the status in their colors */}
      <StagePicker task={{ ...task, ...info }} color={((colors?.stages || []) as Row[]).find((item) => item.title === info.stage)?.color}
        onMoved={(stage) => { onChanged?.({ stage: stage.stage, stage_id: stage.stage_id }); setRefresh(Date.now()); }} />
      <Chip text={info.status_title} color={((colors?.statuses || []) as Row[]).find((item) => String(item.key) === String(info.status_code ?? info.status))?.color} />
      {info.deadline && <span className={info.overdue ? "late" : ""}>до {day(info.deadline)}</span>}
      {info.responsible && <span>{info.responsible}</span>}
    </p>
    {problem && <p className="plugin-problem"><span>{problem}</span></p>}
    <div className="task-card-body" style={{ gridTemplateRows: rows }}>
      {parts.length > 0 && <div className={`task-card-info count-${parts.length}`}>{parts}</div>}
      {both && <CardSplitter split={view.split} onSplit={(split) => changeView({ ...view, split })} />}
      {view.chat && <TaskChat comments={comments} problem={data?.comments_problem} loading={!data}
        onSend={write} onRetry={retry} onEdit={edit} onDelete={remove} ownerId={Number(data?.owner_id) || undefined} people={people} findPeople={findPeople} />}
      {!parts.length && !view.chat && <p className="plugin-note">Усі розділи сховано: увімкніть потрібні кнопками вгорі.</p>}
    </div>
  </aside></PersonCardHost>;
}
