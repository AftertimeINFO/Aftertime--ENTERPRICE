import { Fragment, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { agentMark, agentMarkTitle, bbText, sessionsByTask, type AgentMark } from "./devTasks";
import { hours, pluginGet, pluginSend, type PluginViewProps } from "./pluginApi";
import { CardSplitter, CardToggles, type CardView, type ExtraPart, keepView, ParamsPart, partTitle, PeoplePart, storedView, TaskChat } from "./taskCard";
import { PluginPanel, usePluginPanels } from "./TaskPanels";
import { PersonCardHost } from "./personCard";

/** Plugin «Задачі Bitrix24» (devportal 0.1.0-0.3.0): read-only views of the tasks and of the time by day;
 * 0.3.0 - the task beside the list (description, comments), the agent icon of each task;
 * 0.4.0 - the card like in Bitrix24 (description / participants / parameters, the chat with a field to write). */

const TYPE_ORDER = ["incident", "change", "problem", "project", "other"];
const WEEKDAY = ["", "пн", "вт", "ср", "чт", "пт", "сб", "нд"];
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
  return <span className={`matrix-icon ${mark.state} ${mark.running ? "running" : ""} ${mark.asking ? "asking" : ""}`} aria-hidden="true">
    {columns.map((digits, index) => <i key={index} style={{ animationDelay: `${-index * 0.37}s` }}>{digits + digits}</i>)}
  </span>;
}

function B24Link({ url }: { url: string }) {
  return <a className="b24-link" href={url} target="_blank" rel="noreferrer" title="Відкрити в Bitrix24" aria-label="Відкрити в Bitrix24"
    onClick={(event) => event.stopPropagation()}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </a>;
}

export function DevTasksView({ get, onError, openSettings, openPlugin, openTab }: PluginViewProps) {
  const [scope, setScope] = useState<"open" | "all">("open"), [refresh, setRefresh] = useState(0);
  const [type, setType] = useState(""), [stage, setStage] = useState(""), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const load = useCallback(() => get<Row>(`/tasks?scope=${scope}${refresh ? "&refresh=true" : ""}`), [get, scope, refresh]);
  const { data, busy, problem } = useLoad(load, onError);
  const agents = useAgentSessions(Boolean(openPlugin));
  const tasks: Row[] = data?.tasks || [];
  const stages = useMemo(() => [...new Set(tasks.map((task) => task.stage || "—"))].sort(), [tasks]);
  const shown = tasks.filter((task) => (!type || task.type === type) && (!stage || (task.stage || "—") === stage)
    && (!query || `${task.id} ${task.title}`.toLowerCase().includes(query.toLowerCase())));
  const types: Row = data?.types || {};
  const current = tasks.find((task) => task.id === selected) || null;
  const openAgent = (task: Row) => {
    const own = agents.get(Number(task.id));
    if (own?.length && openTab) openTab({ kind: "agent", sessionId: String(own[0].id), title: `#${task.id} ${own[0].title || task.name}` });
    // 1.29.0: a task without an agent - the settings of the new agent in a tab of their own, the list stays
    else if (openTab) openTab({ kind: "agent-new", taskId: String(task.id), title: task.name });
    else openPlugin?.("agents", "sessions", { task_id: task.id, title: task.name });
  };
  const agentButton = (task: Row) => {
    const mark = agentMark(agents.get(Number(task.id)), Boolean(task.open));
    return <button className="agent-icon" title={agentMarkTitle(mark)} aria-label={agentMarkTitle(mark)}
      onClick={(event) => { event.stopPropagation(); openAgent(task); }}><MatrixIcon mark={mark} /></button>;
  };
  return <div className={`plugin-view dev-tasks ${current ? "split" : ""}`}>
    <div className="dev-tasks-list">
      <div className="plugin-toolbar">
        <div className="plugin-chips">
          <button className={!type ? "active" : ""} onClick={() => setType("")}>Усі <em>{tasks.length}</em></button>
          {TYPE_ORDER.filter((key) => types[key]).map((key) => <button key={key} className={`type-${key} ${type === key ? "active" : ""}`}
            onClick={() => setType(type === key ? "" : key)}>{types[key]} <em>{data?.counts?.[key] || 0}</em></button>)}
        </div>
        <select aria-label="Стадія" value={stage} onChange={(event) => setStage(event.target.value)}>
          <option value="">Усі стадії</option>
          {stages.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select aria-label="Які задачі" value={scope} onChange={(event) => setScope(event.target.value as "open" | "all")}>
          <option value="open">Відкриті</option>
          <option value="all">Відкриті й змінені за період ({data?.days || "…"} дн.)</option>
        </select>
        <input type="search" placeholder="Пошук: номер або назва" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button disabled={busy} onClick={() => setRefresh(Date.now())}>{busy ? "Завантаження…" : "Оновити з Bitrix24"}</button>
      </div>
      <NotConfigured problem={problem} openSettings={openSettings} />
      {data && <p className="plugin-note">Виконавці: {(data.users || []).join(", ")} · отримано {new Date(data.fetched_at).toLocaleTimeString("uk-UA")} · клік по рядку - картка задачі</p>}
      {TYPE_ORDER.filter((key) => shown.some((task) => task.type === key)).map((key) => <section className="dev-group" key={key}>
        <h3 className={`type-${key}`}>{types[key] || key} <em>{shown.filter((task) => task.type === key).length}</em></h3>
        <table className="dev-table">
          <thead><tr>{openPlugin && <th className="agent-col" title="Агент задачі" />}<th>№</th><th>Задача</th><th>Стадія</th>
            <th className="wide">Статус</th><th>Дедлайн</th><th className="wide">Час</th><th className="wide">Виконавець</th></tr></thead>
          <tbody>{shown.filter((task) => task.type === key).map((task) => <tr key={task.id}
            className={`${task.overdue ? "overdue" : ""} ${task.id === selected ? "selected" : ""} clickable`}
            onClick={() => setSelected(task.id === selected ? null : task.id)}>
            {openPlugin && <td className="agent-col">{agentButton(task)}</td>}
            <td className="task-no"><span>{task.id}</span><B24Link url={task.url} /></td>
            <td title={task.title}>{task.name}</td>
            <td>{task.stage || <span className="muted">—</span>}</td>
            <td className="wide">{task.status_title}</td>
            <td className={task.overdue ? "late" : ""}>{day(task.deadline)}{task.overdue ? " · прострочено" : ""}</td>
            <td className="wide">{task.time_spent_seconds ? hours(task.time_spent_seconds) : <span className="muted">—</span>}</td>
            <td className="wide">{task.responsible || task.responsible_id || "—"}</td>
          </tr>)}</tbody>
        </table>
      </section>)}
      {data && !shown.length && <p className="plugin-note">Задач за цими умовами немає.</p>}
    </div>
    {current && <TaskDetail key={current.id} task={current} get={get} onError={onError} onClose={() => setSelected(null)}
      agent={openPlugin ? agentButton(current) : null} />}
  </div>;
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
export function TaskDetail({ task, get, onError, onClose, agent, closeTitle = "Закрити" }: {
  task: Row; get: PluginViewProps["get"]; onError: (message: string) => void; onClose?: () => void; agent?: ReactNode; closeTitle?: string;
}) {
  const [refresh, setRefresh] = useState(0);
  const load = useCallback(() => get<Row>(`/tasks/${task.id}${refresh ? "?refresh=true" : ""}`), [get, task.id, refresh]);
  const { data, busy, problem } = useLoad(load, onError);
  const [view, setView] = useState<CardView>(storedView);
  const changeView = (next: CardView) => { setView(next); keepView(next); };
  const send = useMemo(() => pluginSend("devportal"), []);
  const info: Row = data || task;
  const comments: Row[] = data?.comments || [];
  const description = data ? bbText(data.description) : "";
  // 1.25.0: every panel of a plugin (extension point taskPanels, e.g. «Макет») is a part of the card with its toggle on top
  const panels = usePluginPanels();
  const extras: ExtraPart[] = panels.map((panel) => ({ part: `plugin:${panel.id}`, label: panel.label, title: panel.title }));
  const shownParts = view.info.filter((part) => !part.startsWith("plugin:") || extras.some((extra) => extra.part === part));
  const parts = shownParts.map((part) => <section key={part} className={`task-card-part part-${part.replace(":", "-")}`} aria-label={partTitle(part, extras)}>
    <h4>{partTitle(part, extras)}</h4>
    <div className="task-card-part-body">
      {part === "description" && (!data ? <p className="plugin-note">Завантаження…</p> : description ? <div className="dev-task-text">{description}</div> : <p className="plugin-note">У задачі немає опису.</p>)}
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
      <span className="spacer" />
      <CardToggles view={view} onView={changeView} extras={extras} />
      <button className="link" disabled={busy} onClick={() => setRefresh(Date.now())} title="Перечитати з Bitrix24" aria-label="Перечитати з Bitrix24">{busy ? "…" : "↻"}</button>
      {onClose && <button className="link close" onClick={onClose} title={closeTitle} aria-label={closeTitle}>✕</button>}
    </header>
    <h3 title={info.title}>{info.name}</h3>
    <p className="dev-task-meta">
      <span>{info.stage || "без стадії"}</span><span>{info.status_title}</span>
      {info.deadline && <span className={info.overdue ? "late" : ""}>до {day(info.deadline)}</span>}
      {info.responsible && <span>{info.responsible}</span>}
    </p>
    {problem && <p className="plugin-problem"><span>{problem}</span></p>}
    <div className="task-card-body" style={{ gridTemplateRows: rows }}>
      {parts.length > 0 && <div className={`task-card-info count-${parts.length}`}>{parts}</div>}
      {both && <CardSplitter split={view.split} onSplit={(split) => changeView({ ...view, split })} />}
      {view.chat && <TaskChat comments={comments} problem={data?.comments_problem} loading={!data}
        onSend={(text) => send(`/tasks/${task.id}/comments`, { text }).then(() => setRefresh(Date.now()))} />}
      {!parts.length && !view.chat && <p className="plugin-note">Усі розділи сховано: увімкніть потрібні кнопками вгорі.</p>}
    </div>
  </aside></PersonCardHost>;
}

export function DevTimeView({ plugin, get, onError, openSettings }: PluginViewProps) {
  const [days, setDays] = useState<number>(Number(plugin.settings.days) || 14), [refresh, setRefresh] = useState(0), [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => get<Row>(`/time?days=${days}${refresh ? "&refresh=true" : ""}`), [get, days, refresh]);
  const { data, busy, problem } = useLoad(load, onError);
  const rows: Row[] = data ? [...data.days].reverse() : [];
  const max = Math.max(1, ...rows.map((row) => row.seconds));
  return <div className="plugin-view">
    <div className="plugin-toolbar">
      <label>Період <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
        {[7, 14, 30, 60].map((value) => <option key={value} value={value}>{value} днів</option>)}
      </select></label>
      <button disabled={busy} onClick={() => setRefresh(Date.now())}>{busy ? "Завантаження…" : "Оновити з Bitrix24"}</button>
      {data && <span className="plugin-total">Разом <b>{hours(data.total_seconds)}</b> · {day(data.since)} – {day(data.until)} · задач з часом: {data.tasks_checked}</span>}
    </div>
    <NotConfigured problem={problem} openSettings={openSettings} />
    {data && <p className="plugin-note">⚠ - пакетний запис (понад 4 год одним записом) або день понад 12 год: дата запису - день внесення, а не день роботи. Рахується лише час виконавців: {(data.users || []).join(", ")}.</p>}
    {!!rows.length && <table className="dev-table dev-time">
      <thead><tr><th>Дата</th><th>Час</th><th className="bar-cell" /><th>Задачі</th></tr></thead>
      <tbody>{rows.map((row) => <Fragment key={row.date}>
        <tr className={`${row.seconds ? "" : "empty"} ${row.weekday > 5 ? "weekend" : ""}`} onClick={() => row.items.length && setOpen(open === row.date ? null : row.date)}>
          <td>{day(row.date)} <span className="muted">{WEEKDAY[row.weekday]}</span></td>
          <td><b>{row.seconds ? hours(row.seconds) : "0:00"}</b>{row.bulk && <span className="bulk" title="Пакетний запис: час кількох днів внесено цією датою"> ⚠</span>}</td>
          <td className="bar-cell"><i style={{ width: `${(row.seconds / max) * 100}%` }} className={row.bulk ? "bulk" : ""} /></td>
          <td>{row.items.slice(0, 4).map((item: Row) => `${item.task_id} (${hours(item.seconds)})`).join(", ")}{row.items.length > 4 ? ` … ще ${row.items.length - 4}` : ""}</td>
        </tr>
        {open === row.date && <tr className="dev-time-items"><td colSpan={4}>
          <table><tbody>{row.items.map((item: Row, index: number) => <tr key={index}>
            <td><a href={item.url} target="_blank" rel="noreferrer">{item.task_id}</a></td>
            <td>{item.title}</td>
            <td><b>{hours(item.seconds)}</b>{item.bulk ? " ⚠" : ""}</td>
            <td className="muted">{item.comment}</td>
          </tr>)}</tbody></table>
        </td></tr>}
      </Fragment>)}</tbody>
    </table>}
  </div>;
}
