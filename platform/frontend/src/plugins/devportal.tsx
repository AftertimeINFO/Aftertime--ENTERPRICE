import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { agentMark, agentMarkTitle, bbText, blinks, sessionsByTask, type AgentMark } from "./devTasks";
import { hours, pluginGet, pluginSend, type PluginViewProps } from "./pluginApi";
import { CardSplitter, CardToggles, type CardView, type ExtraPart, keepView, ParamsPart, mergeOutbox, partTitle, PeoplePart, type ChatPerson, type SendOptions, storedView, TaskAttachments, TaskChat } from "./taskCard";
import { PluginPanel, usePluginPanels } from "./TaskPanels";
import { PersonCardHost } from "./personCard";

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
    const mark = agentMark(agents.get(Number(task.id)), Boolean(task.open), Number(task.status));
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
      <span className="spacer" />
      <CardToggles view={view} onView={changeView} extras={extras} counts={{ attachments: data?.attachments?.length || 0 }} />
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
        onSend={write} onRetry={retry} onEdit={edit} onDelete={remove} ownerId={Number(data?.owner_id) || undefined} people={people} findPeople={findPeople} />}
      {!parts.length && !view.chat && <p className="plugin-note">Усі розділи сховано: увімкніть потрібні кнопками вгорі.</p>}
    </div>
  </aside></PersonCardHost>;
}
