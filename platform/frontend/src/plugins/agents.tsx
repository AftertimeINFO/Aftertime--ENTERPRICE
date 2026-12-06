import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../api";
import {
  MODE_HINTS, MODE_TITLES, STATUS_TITLES, agentQuestions, answerText, describeTool, groupTranscript, modesFor, setCostCurrency, systemLine, tokens, toolTitle, transcript, usd,
  type TranscriptBlock, type TranscriptItem,
} from "./agentTranscript";
import { AgentInfoPanel, type AgentInfo, PanelSplitter, PanelToggles, agentInfo, clampWidth, keepWidths, storedWidths } from "./agentInfo";
import { StagesPanel } from "./stages";
import { TaskDetail } from "./devportal";
import { TASK_CONTROL, sessionWait, waitTitle, type AgentMark } from "./devTasks";
import { RunnerStatsButton } from "./runnerStats";
import { pluginGet, pluginSend, type PluginViewProps } from "./pluginApi";
import { renderNote } from "./vaultMarkdown";
import { MessageImages, PendingImages, useDraftText, useImageAttach } from "./agentImages";
import { usePluginPanels } from "./TaskPanels";
import { ErrorBoundary } from "../ui";
import { useTaskType } from "./taskType";

/**
 * Plugin «Агенти ШІ» (agents 0.1.0, Aftertime 1.12.0; layout 1.14.1): agent sessions per Bitrix24 task, like the
 * Claude interface - the conversation, the agent's work folded between its answers, calls waiting for a decision,
 * the plan, stop, branches, changed files, cost and time drafts. The view fills the window: only the session list
 * and the conversation scroll, the composer stays at the bottom. The agent runs on the host (runner, Claude Agent SDK).
 * 1.15.1: the name in the list opens the task window to the right (the task on top, the conversation below), the agent
 * button opens the session in a tab of the application; the controls of the session are in one bar on top.
 */

const ACTIVE = new Set(["queued", "running", "approval"]);
const time = (value?: string) => value ? new Date(value).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" }) : "";
const when = (value?: string) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
const elapsed = (from?: string, now = Date.now()) => {
  if (!from) return "";
  const seconds = Math.max(0, Math.round((now - new Date(from).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} год ${minutes % 60} хв` : `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
};

function Markdown({ text }: { text: string }) {
  const html = useMemo(() => renderNote(text, [], () => "#"), [text]);
  return <div className="agent-md" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function AgentSessionsView({ plugin, get, onError, openView, openTab, state }: PluginViewProps) {
  const send = useMemo(() => pluginSend(plugin.id), [plugin.id]);
  const [runner, setRunner] = useState<Row | null>(null);
  const [connections, setConnections] = useState<Row | null>(null);
  const [contours, setContours] = useState<Row[]>([]);
  const [sessions, setSessions] = useState<Row[]>([]);
  const [taskFilter, setTaskFilter] = useState<string>(state?.task_id ? String(state.task_id) : "");
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<boolean>(Boolean(state?.task_id));
  const [showArchived, setShowArchived] = useState(false);

  const loadList = useCallback(() => {
    const query = new URLSearchParams();
    if (taskFilter.trim()) query.set("task", taskFilter.trim());
    if (showArchived) query.set("archived", "true");
    return get<Row[]>(`/sessions?${query}`).then(setSessions).catch((error) => onError(String(error.message || error)));
  }, [get, taskFilter, showArchived, onError]);
  const loadRunner = useCallback(() => get<Row>("/runner").then((row) => { setCostCurrency(row?.currency); setRunner(row); }).catch(() => setRunner(null)), [get]);

  useEffect(() => { get<Row[]>("/contours").then(setContours).catch((error) => onError(String(error.message || error))); }, [get, onError]);
  useEffect(() => { if (creating) get<Row>("/connections").then(setConnections).catch((error) => onError(String(error.message || error))); }, [get, onError, creating]);
  useEffect(() => { loadList(); loadRunner(); const timer = window.setInterval(() => { loadList(); loadRunner(); }, 5000); return () => window.clearInterval(timer); }, [loadList, loadRunner]);
  useEffect(() => {
    if (state?.task_id) { setTaskFilter(String(state.task_id)); setCreating(true); setSelected(null); }
  }, [state?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // 1.29.0: the settings of a new agent open in a tab of their own (the task of the search, if any); without tabs - here
  const startNew = () => {
    if (openTab) openTab({ kind: "agent-new", taskId: taskFilter.trim() || undefined });
    else { setCreating(true); setSelected(null); }
  };

  return <div className="plugin-view agents-view agents-fill">
    <div className="agents-layout">
      <aside className="agents-list" aria-label="Сесії агентів">
        <div className="agents-list-tools">
          <input type="search" placeholder="Пошук за № задачі" aria-label="Номер задачі" value={taskFilter}
            onChange={(event) => setTaskFilter(event.target.value.replace(/\D/g, ""))} />
          <button className="primary" onClick={startNew} title="Нова сесія агента (налаштування - в окремій вкладці)">+ Нова</button>
        </div>
        <div className="agents-segment" role="tablist" aria-label="Які сесії показувати">
          <button role="tab" aria-selected={!showArchived} className={!showArchived ? "active" : ""} onClick={() => setShowArchived(false)}>Активні</button>
          <button role="tab" aria-selected={showArchived} className={showArchived ? "active" : ""} onClick={() => setShowArchived(true)}>Архів</button>
        </div>
        <div className="agents-list-items">
          {sessions.map((item) => {
            const current = selected === item.id && !creating;
            const pick = () => { setSelected(item.id); setCreating(false); };
            return <div key={item.id} className={`agent-session-row ${current ? "active" : ""}`}>
              <button className="agent-row-agent" title="Відкрити агента в окремій вкладці" aria-label={`Агент сесії «${item.title}» в окремій вкладці`}
                onClick={() => openTab ? openTab({ kind: "agent", sessionId: item.id, title: item.title }) : pick()}>
                <span aria-hidden="true">✦</span><span className={`agent-dot status-${item.status} ${sessionWait(item) ? `wait-${sessionWait(item)}` : ""}`} aria-hidden="true" />
              </button>
              <button className="agent-row-name" aria-current={current ? "true" : undefined} title="Відкрити задачу праворуч" onClick={pick}>
                <b title={item.title}>{item.title}</b>
                <small>
                  {item.task_id ? <span>#{item.task_id}</span> : null}
                  <span className={`agent-badge small ${item.contour}`}>{String(item.contour).toUpperCase()}</span>
                  <span className={`agent-state status-${item.status} ${sessionWait(item) ? `wait-${sessionWait(item)}` : ""}`}
                    title={item.waiting || waitTitle(sessionWait(item)) || undefined}>{STATUS_TITLES[item.status] || item.status}</span>
                  {item.parent_id ? <span>гілка</span> : null}
                  <time className="agent-session-time">{when(item.updated_at)}</time>
                </small>
              </button>
            </div>;
          })}
          {!sessions.length && <p className="plugin-note">{showArchived ? "В архіві" : "Активних"} сесій {taskFilter ? `задачі #${taskFilter} ` : ""}немає.</p>}
        </div>
        <RunnerStatus runner={runner} openSetup={() => openView?.("setup")} />
      </aside>
      <section className="agents-main">
        {creating
          ? <NewSession send={send} contours={contours} connections={connections} task={taskFilter} title={state?.task_id && String(state.task_id) === taskFilter ? String(state.title || "") : ""}
              onCancel={() => setCreating(false)} onCreated={(item) => { setCreating(false); setSelected(item.id); loadList(); }} onError={onError} />
          : selected
            ? <SessionPane key={selected} id={selected} get={get} send={send} contours={contours} onError={onError}
                onOpen={(id) => { setSelected(id); loadList(); }} onChanged={loadList}
                onOpenTab={openTab ? (id, title) => openTab({ kind: "agent", sessionId: id, title }) : undefined} />
            : <div className="agents-empty">
                <h3>Агенти ШІ по задачах</h3>
                <p>Оберіть сесію ліворуч або почніть нову. Агент працює над однією задачею в одному контурі; кожну дію, що змінює систему, ви схвалюєте тут.</p>
                <button className="primary" onClick={startNew}>+ Нова сесія</button>
              </div>}
      </section>
    </div>
  </div>;
}

/** Runner state at the foot of the list: green - a runner is online, amber - none or a settings problem. */
function RunnerStatus({ runner, openSetup }: { runner: Row | null; openSetup: () => void }) {
  if (!runner) return null;
  const live: Row[] = (runner.runners || []).filter((item: Row) => item.online);
  const problems: string[] = [...(live.length ? [] : ["жоден ранер не на зв'язку"]), ...(runner.settings_problems || [])];
  return <div className={`agents-runner ${problems.length ? "warn" : "ok"}`}>
    <div className="agents-runner-line">
      <span className={`agent-dot ${live.length ? "status-idle" : "status-error"}`} aria-hidden="true" />
      <span title={live.map((item) => `${item.runner}: ${item.os_user || "?"}@${item.host || "?"}`).join("\n")}>
        {live.length ? `Ранер: ${live.map((item) => item.runner).join(", ")}` : "Ранер не на зв'язку"}
      </span>
      <RunnerStatsButton compact />
      <button className="icon" onClick={openSetup} title="Налаштування агентів" aria-label="Налаштування агентів">⚙</button>
    </div>
    <small>у черзі {runner.queued || 0} · працює {runner.running || 0}{runner.default_connection ? ` · ${runner.default_connection}` : ""}</small>
    {problems.length > 0 && <small className="agents-problems">{problems.join("; ")}</small>}
  </div>;
}

function NewSession({ send, contours, connections, task, title, onCreated, onCancel, onError }: {
  send: ReturnType<typeof pluginSend>; contours: Row[]; connections: Row | null; task: string; title: string;
  onCreated: (item: Row) => void; onCancel: () => void; onError: (message: string) => void;
}) {
  const [taskId, setTaskId] = useState(task), [name, setName] = useState(title), [contour, setContour] = useState("dev");
  const [mode, setMode] = useState("plan"), [busy, setBusy] = useState(false);
  const draft = `new:${task || "-"}`; // 1.31.1: the task of a new agent survives switching tabs, as the message of a session
  const [prompt, setPrompt] = useDraftText(draft);
  const usable: Row[] = (connections?.items || []).filter((item: Row) => item.enabled);
  const [connection, setConnection] = useState<string>(connections?.default || "");
  const conn = usable.find((item) => item.id === connection) || usable.find((item) => item.id === connections?.default) || usable[0];
  const [model, setModel] = useState(""), [effort, setEffort] = useState("");
  useEffect(() => { setModel(conn?.default_model || ""); setEffort(conn?.effort || ""); }, [conn?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTaskId(task); setName(title); }, [task, title]);
  const chosen = contours.find((item) => item.id === contour);
  const modes = modesFor(chosen?.access);
  useEffect(() => { if (chosen && !modes.some(([key]) => key === mode)) setMode("default"); }, [chosen?.access]); // eslint-disable-line react-hooks/exhaustive-deps
  const attach = useImageAttach(onError, draft);
  const ready = Boolean(prompt.trim() || attach.images.length);
  const forget = () => { setPrompt(""); attach.clear(); };
  const submit = () => {
    setBusy(true);
    send<Row>("/sessions", { task_id: taskId || null, title: name, contour, mode, prompt, connection: conn?.id, model, effort,
      ...(attach.images.length ? { images: attach.payload() } : {}) })
      .then((item) => { forget(); onCreated(item); }).catch((error) => onError(String(error.message || error))).finally(() => setBusy(false));
  };
  return <form className="agent-new" onSubmit={(event) => { event.preventDefault(); submit(); }}>
    <header className="agent-new-head">
      <h3>Нова сесія агента</h3>
      <button type="button" className="link" onClick={() => { forget(); onCancel(); }}>Скасувати</button>
    </header>
    <fieldset>
      <legend>Задача</legend>
      <div className="agent-new-grid">
        <label>Задача Bitrix24 <input value={taskId} inputMode="numeric" placeholder="№ (необов'язково)" onChange={(event) => setTaskId(event.target.value.replace(/\D/g, ""))} /></label>
        <label className="wide">Назва <input value={name} placeholder="з назви задачі або повідомлення" onChange={(event) => setName(event.target.value)} /></label>
      </div>
    </fieldset>
    <fieldset>
      <legend>Де й як працює агент</legend>
      <div className="agent-new-grid">
        <label>Контур <select value={contour} onChange={(event) => setContour(event.target.value)}>
          {contours.map((item) => <option key={item.id} value={item.id}>{item.title} - {item.access === "write" ? "запис" : "лише читання"}</option>)}
        </select></label>
        <label>Режим <select value={mode} onChange={(event) => setMode(event.target.value)}>
          {modes.map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select></label>
      </div>
      {chosen && <p className="agent-hint">
        {chosen.access === "write" ? (["auto", "dontAsk"].includes(mode) ? "Контур дозволяє запис." : "Контур дозволяє запис: кожну дію, що змінює систему, ви схвалюєте.") : "Контур лише для читання: запис файлів і змінні виклики вимкнені правилами."}
        {chosen.lock ? ` Поки агент працює, ресурс ${chosen.lock} змінює лише ця сесія.` : ""}
        {MODE_HINTS[mode] ? ` ${MODE_HINTS[mode]}` : ""}
      </p>}
    </fieldset>
    <fieldset>
      <legend>Модель</legend>
      <div className="agent-new-grid">
        <label>Підключення <select value={conn?.id || ""} onChange={(event) => setConnection(event.target.value)}>
          {usable.map((item) => <option key={item.id} value={item.id}>{item.id === connections?.default ? "★ " : ""}{item.title}</option>)}
        </select></label>
        <label>Модель <input value={model} list="agent-models" placeholder="типова підключення" onChange={(event) => setModel(event.target.value)} /></label>
        <datalist id="agent-models">{(conn?.models || []).map((item: string) => <option key={item} value={item} />)}</datalist>
        {conn?.engine === "claude" && <label>Effort <select value={effort} onChange={(event) => setEffort(event.target.value)}>
          {(connections?.efforts || []).map((value: string) => <option key={value} value={value}>{value || "типовий моделі"}</option>)}
        </select></label>}
      </div>
      {conn?.missing?.length > 0 && <p className="agents-problems">Підключенню «{conn.title}» бракує: {conn.missing.join(", ")} («Налаштування агентів → Підключення»).</p>}
      {!usable.length && <p className="agents-problems">Немає увімкнених підключень: «Налаштування агентів → Підключення».</p>}
    </fieldset>
    <label className={`agent-prompt ${attach.dragging ? "dragging" : ""}`} {...attach.drop}>Завдання агенту
      <PendingImages images={attach.images} onRemove={attach.remove} />
      <textarea rows={6} value={prompt} placeholder="Що має зробити агент… (картинку можна вставити Ctrl+V або перетягнути)"
        onPaste={attach.onPaste}
        onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && ready) { event.preventDefault(); submit(); } }} />
    </label>
    {attach.pickerInput}
    <div className="agent-actions">
      <button type="button" className="agent-attach" onClick={attach.pick} title="Додати картинку з файлу (або Ctrl+V у полі, або перетягнути)">📎 Картинка</button>
      <span className="agent-kbd">Ctrl+Enter</span>
      <button className="primary" disabled={busy || !ready || !usable.length} type="submit">{busy ? "Створення…" : "Запустити агента"}</button>
    </div>
  </form>;
}

/** 1.29.0: the settings of a new agent in a tab of the application; «Запустити агента» turns it into the session tab. */
export function NewAgentTab({ taskId, taskTitle, onError, onCreated, onCancel }: {
  taskId?: string; taskTitle?: string; onError: (message: string) => void; onCreated: (session: Row) => void; onCancel: () => void;
}) {
  const send = useMemo(() => pluginSend("agents"), []);
  const get = useMemo(() => pluginGet("agents"), []);
  const [contours, setContours] = useState<Row[]>([]);
  const [connections, setConnections] = useState<Row | null>(null);
  const [title, setTitle] = useState(taskTitle || "");
  useEffect(() => {
    get<Row[]>("/contours").then(setContours).catch((error) => onError(String(error.message || error)));
    get<Row>("/connections").then(setConnections).catch((error) => onError(String(error.message || error)));
  }, [get, onError]);
  useEffect(() => { // a task opened without its name (search, a restored tab) takes the name from Bitrix24
    if (!taskId || taskTitle) return;
    pluginGet("devportal")<Row>(`/tasks/${taskId}`).then((task) => setTitle(String(task.name || task.title || ""))).catch(() => undefined);
  }, [taskId, taskTitle]);
  return <div className="plugin-view agents-view agents-fill agents-new-tab">
    {connections
      ? <NewSession send={send} contours={contours} connections={connections} task={taskId || ""} title={title} onCreated={onCreated} onCancel={onCancel} onError={onError} />
      : <p className="plugin-note">Завантаження…</p>}
  </div>;
}

/** An agent session in a tab of the application (1.15.1): the same task window, the whole tab for it. */
export function AgentSessionTab({ sessionId, onError, onTitle, onOpenTab, onMark }: {
  sessionId: string; onError: (message: string) => void; onTitle: (title: string) => void; onMark?: (mark: AgentMark) => void;
  onOpenTab: NonNullable<PluginViewProps["openTab"]>;
}) {
  const get = useMemo(() => pluginGet("agents"), []);
  const send = useMemo(() => pluginSend("agents"), []);
  const [contours, setContours] = useState<Row[]>([]);
  useEffect(() => { get<Row[]>("/contours").then(setContours).catch((error) => onError(String(error.message || error))); }, [get, onError]);
  const open = (id: string, title?: string) => onOpenTab({ kind: "agent", sessionId: id, title: title || "Агент" });
  // 1.18.0: the task of the session on the right - the same card as in «Задачі» (description, comments from Bitrix24).
  const tasks = useMemo(() => pluginGet("devportal"), []);
  const [task, setTask] = useState<Row | null>(null);
  const [aside, setAside] = useState(storedTabTask);
  const showAside = (next: boolean) => { setAside(next); try { window.localStorage.setItem(TAB_TASK, next ? "1" : "0"); } catch { /* not kept: fine */ } };
  // 1.22.0: the panel «Агент» (like the side panel of the Claude app) and the widths of both panels (drag the border)
  const [infoOpen, setInfoOpen] = useState(storedTabInfo);
  const showInfo = (next: boolean) => { setInfoOpen(next); try { window.localStorage.setItem(TAB_INFO, next ? "1" : "0"); } catch { /* not kept: fine */ } };
  const [info, setInfo] = useState<AgentInfo | null>(null);
  // 1.32.0: the panel «Стадії» (plugin «Хуки задач»): what Aftertime did at each stage of the task
  const [stagesOpen, setStagesOpen] = useState(storedTabStages);
  const showStages = (next: boolean) => { setStagesOpen(next); try { window.localStorage.setItem(TAB_STAGES, next ? "1" : "0"); } catch { /* not kept: fine */ } };
  // 1.61.0: the panel «План» - right of the conversation, the whole height; opens itself when a plan waits for a decision
  const [planOpen, setPlanOpen] = useState(storedTabPlan);
  const showPlan = (next: boolean) => { setPlanOpen(next); try { window.localStorage.setItem(TAB_PLAN, next ? "1" : "0"); } catch { /* not kept: fine */ } };
  const [refresh, setRefresh] = useState(0);
  const pendingPlan = info?.planApproval?.id ? String(info.planApproval.id) : "";
  useEffect(() => { if (pendingPlan) setPlanOpen(true); }, [pendingPlan]);
  const [widths, setWidths] = useState(storedWidths);
  const width = (key: string, value: number) => setWidths((now) => { const next = { ...now, [key]: value }; keepWidths(next); return next; });
  useEffect(() => { // a window made narrower keeps the panels within it
    const fit = () => setWidths((now) => ({ task: clampWidth(now.task, window.innerWidth), info: clampWidth(now.info, window.innerWidth),
      stages: clampWidth(now.stages, window.innerWidth), plan: clampWidth(now.plan, window.innerWidth) }));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  // 1.38.0: the task is closed in Bitrix24 (also «Очікує на контроль» after the hook «Закриття задачі») - the icon is green
  const [sessionRow, setSessionRow] = useState<Row | null>(null);
  const [taskClosed, setTaskClosed] = useState(false);
  const [taskStatus, setTaskStatus] = useState(0); // 1.48.0: 4 «Очікує на контроль» - the icon blinks until «Затвердити»
  const [closedCheck, setClosedCheck] = useState(0);
  const taskId = sessionRow?.task_id;
  useEffect(() => {
    if (!taskId) { setTaskClosed(false); return undefined; }
    let first = true;
    const check = () => {
      tasks<Row>(`/tasks/${taskId}${first && closedCheck ? "?refresh=true" : ""}`, 20_000)
        .then((value) => { setTaskClosed(value.open === false); setTaskStatus(Number(value.status) || 0); }).catch(() => undefined);
      first = false;
    };
    check();
    const timer = window.setInterval(check, 60_000);
    return () => window.clearInterval(timer);
  }, [taskId, tasks, closedCheck]);
  useEffect(() => {
    if (!sessionRow) return;
    const session = sessionRow;
    onMark?.({ state: taskClosed ? "done" : "idle", running: String(session.status) === "running", asking: session.status === "approval",
      waiting: sessionWait(session),
      finished: !taskClosed && String(session.status) === "idle", // 1.34.0: the agent ended its turn - the tab icon blinks
      control: taskClosed && taskStatus === TASK_CONTROL }); // 1.48.0: not approved by the creator yet - it blinks too
  }, [sessionRow, taskClosed, taskStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  const onSession = useCallback((session: Row) => {
    // 1.19.0: the tab shows the agent icon and «#task title»
    onTitle(session.task_id ? `#${session.task_id} ${session.title || ""}`.trim() : session.title || "Агент");
    setSessionRow(session);
    setTask((now) => !session.task_id ? null : now?.id === session.task_id ? now
      : { id: session.task_id, url: session.task_url || "", name: session.title || `Задача ${session.task_id}` });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const left = task && aside;
  const stagesOn = !!task && stagesOpen;
  const hasPlan = !!(info?.plans?.length || info?.planApproval);
  const planOn = hasPlan && planOpen;
  const columns = ["minmax(0, 1fr)", ...(planOn ? ["6px", `${widths.plan}px`] : []), ...(left ? ["6px", `${widths.task}px`] : []), ...(stagesOn ? ["6px", `${widths.stages}px`] : []),
    ...(infoOpen ? ["6px", `${widths.info}px`] : [])].join(" ");
  const toggles = <PanelToggles task={!!left} info={infoOpen} hasTask={!!task} onTask={() => showAside(!aside)} onInfo={() => showInfo(!infoOpen)}
    stages={stagesOn} onStages={() => showStages(!stagesOpen)}
    plan={planOn} hasPlan={hasPlan} planWaiting={!!pendingPlan} onPlan={() => showPlan(!planOn)} />;
  // 1.61.0: the icons are pinned to the top right corner of the tab, not to the toolbar of the conversation - opening
  // the task or another panel no longer moves (or wraps) them
  return <div className="plugin-view agents-view agents-fill agents-tab-page panels" style={{ gridTemplateColumns: columns }}>
    <div className="agents-tab-toggles">{toggles}</div>
    <div className="agents-tab-main">
      <SessionPane key={sessionId} id={sessionId} inTab get={get} send={send} contours={contours} onError={onError}
        onOpen={open} onChanged={() => {}} onSession={onSession} taskAside={!!left} onInfo={setInfo}
        planAside refresh={refresh} onPlan={() => showPlan(true)} />
    </div>
    {planOn && <PanelSplitter label="План" width={widths.plan} onWidth={(value) => width("plan", value)} onReset={() => width("plan", 560)} />}
    {planOn && <PlanPanel info={info} onClose={() => showPlan(false)}
      onDecide={(approval, body) => send(`/approvals/${approval}`, body).then(() => setRefresh((value) => value + 1))
        .catch((error) => onError(String(error.message || error)))} />}
    {left && <PanelSplitter label="Задача" width={widths.task} onWidth={(value) => width("task", value)} onReset={() => width("task", 420)} />}
    {left && <TaskDetail key={task.id} task={task} get={tasks} onError={onError} onClose={() => showAside(false)} closeTitle="Сховати задачу" />}
    {stagesOn && <PanelSplitter label="Стадії" width={widths.stages} onWidth={(value) => width("stages", value)} onReset={() => width("stages", 340)} />}
    {stagesOn && <StagesPanel sessionId={sessionId} onClose={() => showStages(false)} onError={onError}
      onTaskClosed={() => setClosedCheck((value) => value + 1)} />}
    {infoOpen && <PanelSplitter label="Агент" width={widths.info} onWidth={(value) => width("info", value)} onReset={() => width("info", 300)} />}
    {infoOpen && <AgentInfoPanel info={info} onClose={() => showInfo(false)} />}
  </div>;
}

/** 1.28.0: « · 5 год: 100% · 7 днів: немає даних» - the use of the 5-hour and the weekly windows for the waiting line. */
function limitUse(limits?: Row): string {
  const windows: Row[] = (limits?.windows || []).filter((item: Row) => item.window === "five_hour" || item.window === "seven_day");
  return windows.map((item) => ` · ${item.title}: ${typeof item.utilization === "number" ? `${Math.round(item.utilization * 100)}%` : "немає даних"}`).join("");
}

/** 1.22.0: the limits of the Claude account of the session (from rate_limit_event of Claude Code). */
function LimitStrip({ limits, connection, onRelease }: { limits?: Row; connection?: string; onRelease?: (connection: string) => void }) {
  const windows: Row[] = limits?.windows || [];
  // 1.76.0: the strip is always shown - its button opens «Статистика ранера» even before Claude Code reported a limit
  if (!windows.some((item) => !item.unknown) && !limits?.blocked_until) return <div className="agent-limits" role="status" aria-label="Ліміти Claude">
    <span className="agent-limits-title">Ліміти Claude</span><span className="agent-limit unknown">немає даних</span><RunnerStatsButton compact />
  </div>;
  const at = (value?: string) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
  return <div className={`agent-limits ${limits?.blocked_until ? "blocked" : ""}`} role="status" aria-label="Ліміти Claude">
    <span className="agent-limits-title">Ліміти Claude</span>
    {windows.map((item) => {
      if (item.unknown) return <span key={item.window} className="agent-limit unknown" title={`${item.title}: Claude Code ще не повідомляв про це вікно (він надсилає дані лише біля межі)`}><b>{item.title}</b> немає даних</span>;
      const used = typeof item.utilization === "number" ? Math.round(item.utilization * 100) : null;
      const state = item.status === "rejected" ? "rejected" : item.status === "allowed_warning" ? "warning" : "ok";
      return <span key={item.window} className={`agent-limit ${state}`}
        title={`${item.title}: ${state === "rejected" ? "вичерпано" : state === "warning" ? "наближається до межі" : "у межах"}${item.resets_at ? `, скидання ${at(item.resets_at)}` : ""}`}>
        <b>{item.title}</b>
        {used !== null && <span className="agent-limit-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, used)}%` }} /></span>}
        {used !== null ? `${used}%` : state === "rejected" ? "вичерпано" : state === "warning" ? "близько" : "ок"}
        {item.resets_at && <em>↻ {at(item.resets_at)}</em>}
      </span>;
    })}
    {limits?.blocked_until && <span className="agent-limit rejected">Вичерпано: продовження о {at(limits.blocked_until)}</span>}
    {limits?.blocked_until && connection && onRelease && <button className="agent-limit-retry" onClick={() => onRelease(connection)}
      title="Ліміт спільний з іншими клієнтами облікового запису Claude і міг уже відновитися: відпустити чергу зараз. Якщо ліміт ще діє, хід знову стане в чергу до скидання">Спробувати зараз</button>}
    <RunnerStatsButton compact />
  </div>;
}

const TAB_INFO = "aftertime.agents.tab-info";
const storedTabInfo = () => { try { return window.localStorage.getItem(TAB_INFO) === "1"; } catch { return false; } };
const TAB_PLAN = "aftertime.agents.tab-plan";
const storedTabPlan = () => { try { return window.localStorage.getItem(TAB_PLAN) === "1"; } catch { return false; } };
const TAB_STAGES = "aftertime.agents.tab-stages";
const storedTabStages = () => { try { return window.localStorage.getItem(TAB_STAGES) === "1"; } catch { return false; } };
const TAB_TASK = "aftertime.agents.tab-task";
const storedTabTask = () => { try { return window.localStorage.getItem(TAB_TASK) !== "0"; } catch { return true; } };
const TASK_OPEN = "aftertime.agents.task-open";
const storedTaskOpen = () => { try { return window.localStorage.getItem(TASK_OPEN) !== "0"; } catch { return true; } };

function SessionPane({ id, get, send, contours, onError, onOpen, onChanged, onOpenTab, onTitle, onSession, onInfo, headerExtra, taskAside = false, inTab = false,
  planAside = false, refresh = 0, onPlan }: {
  id: string; get: PluginViewProps["get"]; send: ReturnType<typeof pluginSend>; contours: Row[];
  onError: (message: string) => void; onOpen: (id: string, title?: string) => void; onChanged: () => void;
  onOpenTab?: (id: string, title: string) => void; onTitle?: (title: string) => void; inTab?: boolean;
  onSession?: (session: Row) => void; taskAside?: boolean; onInfo?: (info: AgentInfo) => void; headerExtra?: ReactNode;
  /** 1.61.0: the plan is shown in the panel «План» of the tab, not in the dock above the composer */
  planAside?: boolean; refresh?: number; onPlan?: () => void;
}) {
  const [detail, setDetail] = useState<Row | null>(null);
  const [events, setEvents] = useState<Row[]>([]);
  const [tab, setTab] = useState<"chat" | "files" | "time" | "turns" | `plugin:${string}`>("chat");
  // 1.27.0: tabs given by plugins for the task of the session (extension point taskPanels.agentTab, e.g. «Макет»)
  const pluginTabs = usePluginPanels().filter((panel) => panel.AgentTab);
  const [following, setFollowing] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState(""), [forking, setForking] = useState(false), [forkContour, setForkContour] = useState("");
  const [model, setModel] = useState("");
  const [restore, setRestore] = useState<Restored | null>(null);
  const last = useRef(0);
  const chat = useRef<HTMLDivElement | null>(null);

  const load = useCallback(() => get<Row>(`/sessions/${id}?after=${last.current}`).then((data) => {
    if (data.events.length) {
      last.current = data.events[data.events.length - 1].seq;
      setEvents((all) => [...all, ...data.events]);
    }
    setCostCurrency(data?.currency); // 1.77.0: the cost in the currency of the settings
    setDetail(data);
    return data;
  }), [get, id]);

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const tick = () => load().then((data) => {
      if (!stopped) timer = window.setTimeout(tick, ACTIVE.has(data.session.status) ? 1500 : 8000);
      if (data.more && !stopped) { window.clearTimeout(timer); timer = window.setTimeout(tick, 50); }
    }).catch((error) => { onError(String(error.message || error)); if (!stopped) timer = window.setTimeout(tick, 8000); });
    tick();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [load, onError]);
  useEffect(() => { if (refresh) load().catch(() => undefined); }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const toBottom = useCallback(() => { const el = chat.current; if (el) el.scrollTop = el.scrollHeight; }, []);
  // 1.75.0: the conversation always opens at its end. A hidden tab of Aftertime (``display: none``) loses its scroll, and
  // the blocks grow after they are drawn (markdown, pictures, tool calls) - so: the chat shown again goes to the end and
  // follows it; while it follows, every growth of the content keeps it at the end (scrolled up by hand - it stays).
  const followRef = useRef(true);
  followRef.current = following;
  const watcher = useRef<{ resize: ResizeObserver; children: MutationObserver } | null>(null);
  const chatRef = useCallback((el: HTMLDivElement | null) => {
    watcher.current?.resize.disconnect();
    watcher.current?.children.disconnect();
    watcher.current = null;
    chat.current = el;
    if (!el) return;
    let shown = el.clientHeight > 0;
    const end = () => { el.scrollTop = el.scrollHeight; };
    const resize = new ResizeObserver(() => {
      const now = el.clientHeight > 0;
      if (now && !shown) {
        followRef.current = true;
        setFollowing(true);
        end();
        window.requestAnimationFrame(end);
      } else if (now && followRef.current) end();
      shown = now;
    });
    resize.observe(el);
    [...el.children].forEach((child) => resize.observe(child));
    const children = new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach((node) => {
      if (node instanceof Element) resize.observe(node);
    })));
    children.observe(el, { childList: true });
    watcher.current = { resize, children };
    end();
  }, []);
  useEffect(() => { if (following && tab === "chat") toBottom(); }, [events.length, detail?.approvals?.length, tab, following, toBottom]);

  const session: Row | undefined = detail?.session;
  const taskType = useTaskType(session?.task_id);
  const active = session ? ACTIVE.has(session.status) : false;
  useEffect(() => { if (session?.mode) setMode(session.mode); }, [session?.mode]);
  useEffect(() => { setModel(session?.model || ""); }, [session?.model]);
  useEffect(() => { if (session?.contour) setForkContour(session.contour); }, [session?.contour]);
  useEffect(() => { if (session?.title) onTitle?.(session.title); }, [session?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (session) onSession?.(session); }, [session?.task_id, session?.task_url, session?.title, session?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  const items = useMemo(() => transcript(events), [events]);
  const blocks = useMemo(() => groupTranscript(items), [items]);
  const plans = useMemo(() => items.filter((item) => item.kind === "tool" && item.name === "ExitPlanMode" && item.input?.plan), [items]);
  useEffect(() => {
    if (!detail || !onInfo) return;
    const planApproval = ((detail.approvals || []) as Row[]).find((item) => item.tool === "ExitPlanMode") || null;
    onInfo({ ...agentInfo(detail, events), plans, planApproval });
  }, [detail, events, plans]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (task: Promise<unknown>) => task.then(() => { load(); onChanged(); }).catch((error) => onError(String(error.message || error)));
  if (!detail || !session) return <p className="plugin-note">Завантаження сесії…</p>;
  const turns: Row[] = detail.turns;
  const waiting = turns.find((turn) => turn.status === "queued" && turn.waiting);
  // 1.46.0: messages waiting behind the running one (or behind the first queued one, while it waits for a runner)
  const queuedTurns = turns.filter((turn) => turn.status === "queued");
  const running = turns.find((turn) => turn.status === "running");
  const held = running ? queuedTurns : queuedTurns.slice(1);
  const current = running || queuedTurns[0];
  const giveBack = (items: Row[]) => {
    const list = items.filter(Boolean);
    if (!list.length) return;
    setRestore({ seq: Date.now(), prompt: list.map((item) => String(item.prompt || "")).filter(Boolean).join("\n\n"), images: list.flatMap((item) => item.images || []) });
    const back = list[list.length - 1]?.mode;
    if (back) setMode(back);
  };
  const editQueued = (turn: Row) => send<Row>(`/sessions/${id}/turns/${turn.id}/cancel`).then((back) => { giveBack([back]); load(); onChanged(); })
    .catch((error) => onError(String(error.message || error)));
  const lastActivity = blocks.length ? blocks[blocks.length - 1].key : "";
  const submit = (prompt: string, images: Row[] = []) => {
    const pictures = images.length ? { images } : {}; // 1.31.0: pasted pictures go with the message
    if (forking) {
      send<Row>(`/sessions/${id}/fork`, { prompt, mode, contour: forkContour, ...pictures }).then((child) => onOpen(child.id, child.title)).catch((error) => onError(String(error.message || error)));
      setForking(false);
    } else {
      setFollowing(true);
      act(send(`/sessions/${id}/messages`, { prompt, mode, ...pictures, ...(model && model !== session.model ? { model } : {}) }));
    }
  };
  return <div className="agent-session">
    <header className="agent-head">
      <div className="agent-head-title">
        <span className={`agent-pill status-${session.status} ${sessionWait(session) ? `wait-${sessionWait(session)}` : ""}`} title={session.waiting || undefined}><span className={`agent-dot status-${session.status} ${sessionWait(session) ? `wait-${sessionWait(session)}` : ""}`} aria-hidden="true" />{STATUS_TITLES[session.status] || session.status}</span>
        {/* 1.84.0: the type of the task before the title, the link to it in the task manager after */}
        {taskType && <span className="agent-task-type" style={taskType.color ? { ["--type" as string]: taskType.color } : undefined} title={`Тип задачі: ${taskType.title}`}>{taskType.title}</span>}
        <h3 title={session.title}>{session.title}</h3>
        {session.task_id && (taskType?.url || session.task_url) && <a className="agent-task-link" href={taskType?.url || session.task_url} target="_blank" rel="noreferrer"
          title={`Відкрити задачу #${session.task_id} у ${taskType?.source || "Bitrix24"}`} aria-label={`Відкрити задачу #${session.task_id} у ${taskType?.source || "Bitrix24"}`}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </a>}
        <span className="agent-usage" title={`Підключення: ${session.connection || "—"}`
          + (detail.subscription ? "\nПідписка Claude: це оцінка за цінами API, а не списання - підписка обмежена лімітами" : "")
          + `\nВхідні / вихідні / з кешу: ${tokens(session.input_tokens)} / ${tokens(session.output_tokens)} / ${tokens(session.cache_read_tokens)} токенів`}>
          {detail.subscription ? "≈ " : ""}{usd(session.cost_usd)}{detail.subscription ? " за цінами API" : ""} · {tokens((session.input_tokens || 0) + (session.output_tokens || 0) + (session.cache_read_tokens || 0))} токенів
        </span>
      </div>
      <div className="agent-toolbar" role="toolbar" aria-label="Керування сесією">
        <nav className="agent-tabs" role="tablist">
          {([["chat", "Розмова", 0], ["files", "Змінені файли", detail.files.length], ["time", "Час", 0], ["turns", "Повідомлення", turns.length]] as const).map(([key, label, count]) =>
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
              {label}{count ? <span className="agent-count">{count}</span> : null}
            </button>)}
          {session.task_id ? pluginTabs.map((panel) => <button key={panel.id} role="tab" aria-selected={tab === `plugin:${panel.id}`} className={tab === `plugin:${panel.id}` ? "active" : ""}
            onClick={() => setTab(`plugin:${panel.id}`)} title={panel.title}>{panel.label}</button>) : null}
        </nav>
        <div className="agent-toolbar-controls">
          {(detail.models || []).length > 0 && <select value={model} onChange={(event) => setModel(event.target.value)} aria-label="Модель"
            title="Модель наступних повідомлень (змінюється разом із наступним повідомленням)">
            {!(detail.models as string[]).includes(model) && model && <option value={model}>{model}</option>}
            {(detail.models as string[]).map((item) => <option key={item} value={item}>{item}</option>)}
          </select>}
          <select value={mode} onChange={(event) => setMode(event.target.value)} aria-label="Режим повідомлення" title={`Режим наступного повідомлення. ${MODE_HINTS[mode] || ""}`}>
            {modesFor(contours.find((item) => item.id === (forking && forkContour ? forkContour : session.contour))?.access, mode)
              .map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
          <label className="agent-check" title="Нова сесія продовжує цю розмову з цього місця, ця лишається як є">
            <input type="checkbox" checked={forking} disabled={!session.sdk_session} onChange={(event) => setForking(event.target.checked)} /> гілкою
          </label>
          {forking && <select value={forkContour} onChange={(event) => setForkContour(event.target.value)} aria-label="Контур гілки" title="Контур нової гілки">
            {contours.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>}
          {!inTab && onOpenTab && <button onClick={() => onOpenTab(id, session.title)} title="Відкрити агента в окремій вкладці">⧉ Вкладкою</button>}
          {active
            ? <button className="danger" title={held.length ? "Зупинити агента; повідомлення з черги повернуться в поле для редагування" : "Зупинити агента"}
              onClick={() => act(send<Row>(`/sessions/${id}/stop`).then((stopped) => giveBack(stopped?.restored || [])))}>■ Зупинити</button>
            : session.archived
              // 1.44.0 (вимога користувача 30.11): «В архів» прибрано - архівує лише стадія «Архівування» панелі «Стадії»
              ? <button onClick={() => act(send(`/sessions/${id}/archive`, { archived: false }))}>З архіву</button>
              : null}
          {headerExtra}
        </div>
      </div>
    </header>
    <LimitStrip limits={detail.limits} connection={session.connection} onRelease={(conn) => act(send(`/limits/${encodeURIComponent(conn)}/release`, {}))} />
    {waiting && <p className="agent-banner warn" role="status">⏳ {waiting.waiting}</p>}
    {session.last_error && !active && <p className="agent-banner error" role="alert">Помилка: {session.last_error}</p>}
    {/* 1.63.0 (вимога користувача 02.12): «усі операції» a person allowed - seen while in force, taken back here */}
    {((detail.grants || []) as Row[]).map((grant) => <p key={`${grant.scope}-${grant.turn_id || ""}`} className="agent-banner grant" role="status">
      ✓ Дозволено {grant.title} - агент не питає дозволу (крім питань, плану, оновлення бази й небезпечних дій EDT)
      <button onClick={() => act(send(`/sessions/${id}/grants/${grant.scope}${grant.scope === "turn" ? `?turn_id=${grant.turn_id}` : ""}`, undefined, "DELETE"))}>Скасувати</button>
    </p>)}
    {tab === "chat" && <>
      <TaskPanel session={session} forks={detail.forks || []} onOpen={onOpen} noBody={taskAside} />
      <div className="agent-chat-wrap">
        <div className="agent-chat" ref={chatRef} aria-label="Переписка з агентом" onScroll={(event) => { const el = event.currentTarget; if (el.clientHeight > 0) setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 80); }}>
          <OpenCalls.Provider value={new Set((detail.approvals as Row[]).map((item) => String(item.tool_use_id || "")))}>
            <SessionOf.Provider value={id}>
            {blocks.map((block) => block.type === "activity"
              ? <ActivityBlock key={block.key} block={block} live={active && block.key === lastActivity} />
              : <TranscriptRow key={block.key} item={block.item} />)}
            </SessionOf.Provider>
          </OpenCalls.Provider>
          {active && !detail.approvals.length && <p className="agent-working" role="status">
            <span className="agent-spinner" aria-hidden="true" />{session.status === "queued" ? (waiting ? `${waiting.waiting} - хід почнеться сам${limitUse(detail.limits)}` : "У черзі ранера") : "Агент працює"}{current?.started_at ? ` · ${elapsed(current.started_at, now)}` : ""}
          </p>}
        </div>
        {!following && <button className="agent-jump" onClick={() => { setFollowing(true); toBottom(); }}>↓ До останнього</button>}
      </div>
      {/* 1.19.1: calls waiting for a person are docked above the composer - the buttons stay in sight, the conversation does not move */}
      {(detail.approvals as Row[]).length > 0 && <div className="agent-approvals" aria-label="Чекають вашого рішення">
        {(detail.approvals as Row[]).map((item) => planAside && item.tool === "ExitPlanMode"
          // 1.61.0: the plan itself is in the panel «План» on the right (the whole height); here - only where to find it
          ? <div key={item.id} className="agent-approval agent-plan-note" role="alert">
            <span className="agent-approval-head">Агент пропонує план · {time(item.created_at)} - схваліть або відхиліть у панелі «План» праворуч</span>
            {onPlan && <button className="primary" onClick={onPlan}>Показати план</button>}
          </div>
          : <ApprovalCard key={item.id} item={item} taskId={session.task_id ? String(session.task_id) : ""} onDecide={(body) => act(send(`/approvals/${item.id}`, body))} />)}
      </div>}
      <QueuePanel turns={held} sessionId={id} events={events} onNow={(turn) => act(send(`/sessions/${id}/turns/${turn.id}/now`))} onEdit={editQueued}
        onDrop={(turn) => act(send(`/sessions/${id}/turns/${turn.id}/cancel`))} />
      <Composer session={id} blocked={false} busy={active && !forking} forking={forking} onSubmit={submit} onError={onError}
        restore={restore} onEditLast={held.length ? () => editQueued(held[held.length - 1]) : undefined} />
    </>}
    {tab !== "chat" && <div className="agent-tab-body">
      {tab === "files" && <FilesTab files={detail.files} />}
      {tab === "time" && <TimeTab drafts={detail.time} session={session} />}
      {tab === "turns" && <TurnsTab turns={turns} />}
      {tab.startsWith("plugin:") && pluginTabs.filter((panel) => tab === `plugin:${panel.id}`).map(({ id: pluginId, AgentTab }) => AgentTab &&
        <ErrorBoundary key={pluginId}><AgentTab task={{ id: session.task_id, title: session.title, url: session.task_url }} onError={onError} /></ErrorBoundary>)}
    </div>}
  </div>;
}

/** The upper part of the task window: the task (number, contour, model, branches) and its description from Bitrix24. */
function TaskPanel({ session, forks, onOpen, noBody = false }: { session: Row; forks: Row[]; onOpen: (id: string, title?: string) => void; noBody?: boolean }) {
  const [stored, setOpen] = useState(storedTaskOpen);
  const open = stored && !noBody; // the task is beside the conversation (1.18.0): its description is not repeated above the conversation
  const toggle = () => { const next = !open; setOpen(next); try { window.localStorage.setItem(TASK_OPEN, next ? "1" : "0"); } catch { /* not kept: fine */ } };
  return <section className={`agent-task ${open ? "open" : ""}`} aria-label="Задача">
    <div className="agent-task-head">
      {!noBody && <button className="agent-task-toggle" aria-expanded={open} onClick={toggle} title={open ? "Згорнути опис задачі" : "Показати опис задачі"}>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span> Задача
      </button>}
      {session.task_id ? <a href={session.task_url || "#"} target="_blank" rel="noreferrer" title="Задача в Bitrix24">#{session.task_id} ↗</a> : <span className="muted">без задачі Bitrix24</span>}
      <span className={`agent-badge small ${session.contour}`} title="Контур">{session.contour_title}</span>
      <span className="mono" title="Модель · effort">{session.model || "типова модель"}{session.effort ? ` · ${session.effort}` : ""}</span>
      {session.parent_id && <button className="link" onClick={() => onOpen(session.parent_id)}>↰ вихідна сесія</button>}
      {forks.length > 0 && <span className="agent-task-forks">гілки: {forks.map((child) => <button key={child.id} className="link" onClick={() => onOpen(child.id, child.title)}>{child.title}</button>)}</span>}
    </div>
    {open && <div className="agent-task-body">
      {session.context ? <Markdown text={String(session.context)} />
        : <p className="plugin-note">{session.task_id ? "У задачі Bitrix24 немає опису." : "Сесія не прив'язана до задачі: агент знає лише ваші повідомлення."}</p>}
    </div>}
  </section>;
}

/** The agent's work between two answers, folded: open while it is the live end of the conversation. */
function ActivityBlock({ block, live }: { block: Extract<TranscriptBlock, { type: "activity" }>; live: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? live;
  const last = block.last;
  const lastLine = last.kind === "tool" ? `${toolTitle(last.name)} ${describeTool(last.name, last.input)}` : last.kind === "thinking" ? "міркує…" : "";
  const counts = [block.tools ? `${block.tools} ${block.tools === 1 ? "виклик" : block.tools < 5 ? "виклики" : "викликів"}` : "міркування",
    block.failed ? `${block.failed} з помилкою` : ""].filter(Boolean).join(" · ");
  return <details className={`agent-activity ${live ? "live" : ""} ${block.failed ? "has-failed" : ""}`} open={shown}
    onToggle={(event) => { const next = (event.currentTarget as HTMLDetailsElement).open; if (next !== shown) setOpen(next); }}>
    <summary>
      <span className="agent-activity-title">{live ? <span className="agent-spinner" aria-hidden="true" /> : <span aria-hidden="true">⚙</span>} Дії агента · {counts}</span>
      <span className="agent-activity-names">{shown || !lastLine ? block.names.slice(0, 6).join(", ") + (block.names.length > 6 ? "…" : "") : lastLine}</span>
    </summary>
    {shown && <div className="agent-activity-body">{block.items.map((item) => <TranscriptRow key={item.seq} item={item} />)}</div>}
  </details>;
}

/** 1.31.0: the session of the conversation - the address of the pictures of its messages. */
const SessionOf = createContext<string>("");

function TranscriptRow({ item }: { item: TranscriptItem }) {
  const sessionId = useContext(SessionOf);
  switch (item.kind) {
    case "user":
      return <div className="agent-msg user"><div className="agent-msg-head">Ви · {time(item.at)}{item.mode ? ` · ${MODE_TITLES[item.mode] || item.mode}` : ""}</div>
        <MessageImages sessionId={sessionId} images={item.images} />{item.text ? <Markdown text={item.text} /> : null}</div>;
    case "text":
      return <div className={`agent-msg assistant ${item.sub ? "sub" : ""}`}><div className="agent-msg-head">{item.sub ? "Субагент" : "Агент"} · {time(item.at)}</div><Markdown text={item.text} /></div>;
    case "thinking":
      return <details className={`agent-thinking ${item.sub ? "sub" : ""}`}><summary>Міркування</summary><div className="pre">{item.text}</div></details>;
    case "notice":
      return <p className={`agent-status ${item.sub ? "sub" : ""}`}>{item.text}</p>;
    case "error":
      return <p className="agent-banner error">{item.text}</p>;
    case "status":
      return <div className="agent-divider"><span>{time(item.at)} · {item.text}</span></div>;
    case "system": {
      const line = systemLine(item.data);
      return <p className="agent-status" title={line.title}>{line.text}</p>;
    }
    case "finish":
      return <p className={`agent-finish status-${item.status}`}>
        {item.status === "done" ? "✓ Готово" : item.status === "stopped" ? "■ Зупинено" : "✕ Помилка"} · {usd(item.cost)}{item.turns ? ` · кроків ${item.turns}` : ""}
        {item.error ? ` · ${item.error}` : ""}</p>;
    case "tool": {
      if (item.name === "AskUserQuestion") return <QuestionsRow item={item} />;
      const summary = describeTool(item.name, item.input);
      const state = item.denied ? "denied" : item.decision?.decision === "deny" ? "denied" : item.result?.error ? "failed" : item.result ? "done" : "pending";
      return <details className={`agent-tool ${state} ${item.sub ? "sub" : ""}`}>
        <summary><b>{toolTitle(item.name)}</b> <span className="agent-tool-arg">{summary}</span>
          {item.denied && <em> · заборонено ({item.denied})</em>}
          {item.decision && <em> · {item.decision.decision === "allow" ? "дозволено вами" : `відхилено вами${item.decision.message ? `: ${item.decision.message}` : ""}`}</em>}
          {item.policy && <em className={`agent-policy-mark ${item.policy.decision}`} title={`${item.policy.layer || ""}: ${item.policy.reason || ""}`}>
            {" · "}{item.policy.decision === "allow" ? "дозволено Aftertime" : "заборонено Aftertime"}{item.policy.rule ? ` (${item.policy.rule})` : ""}</em>}
        </summary>
        {item.name === "ExitPlanMode" && item.input.plan ? <Markdown text={String(item.input.plan)} /> : <pre>{JSON.stringify(item.input, null, 2)}</pre>}
        {item.result && <pre className={item.result.error ? "agent-result error" : "agent-result"}>{item.result.text || "(порожньо)"}</pre>}
      </details>;
    }
    default:
      return null;
  }
}

/** Tool calls of the session still waiting for a person (``tool_use_id`` of the open approvals). */
const OpenCalls = createContext<Set<string>>(new Set());

/** The agent's questions in the conversation with the answers given (or why there are none). */
function QuestionsRow({ item }: { item: Extract<TranscriptItem, { kind: "tool" }> }) {
  const questions = agentQuestions(item.input);
  const decision = item.decision;
  const answers: Row = decision?.answers || {};
  const open = useContext(OpenCalls);
  // A question closed with its turn (stop, timeout) leaves no decision event: «waiting» only while its request is open.
  const state = decision ? (decision.decision === "allow" ? "answered" : "denied") : item.denied ? "denied"
    : item.result && !item.result.error ? "answered" : open.has(item.id) ? "pending" : "denied";
  return <div className={`agent-questions ${state}`}>
    <div className="agent-msg-head">Агент питає · {time(item.at)}</div>
    {questions.map((question) => <div key={question.question} className="agent-question-line">
      <p>{question.header ? <b>{question.header}: </b> : null}{question.question}</p>
      {answers[question.question] != null && <p className="agent-answer">→ {answerText(answers[question.question])}</p>}
    </div>)}
    {decision?.response && <p className="agent-answer">→ {String(decision.response)}</p>}
    {state === "pending" && <p className="agent-status">Чекає вашої відповіді нижче.</p>}
    {state === "denied" && <p className="agent-status">Без відповіді{decision?.message ? `: ${decision.message}` : item.denied ? ` (${item.denied})` : " - хід закрито"}.</p>}
  </div>;
}

/** The answer form for ``AskUserQuestion``: an option (several for a multiple choice) or own text per question. */
function QuestionCard({ item, onDecide }: { item: Row; onDecide: (body: Row) => void }) {
  const questions = agentQuestions(item.input);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const [reply, setReply] = useState("");
  const answers: Row = {};
  for (const question of questions) {
    const text = (own[question.question] || "").trim();
    const labels = picked[question.question] || [];
    if (text) answers[question.question] = question.multiSelect ? [...labels, text] : text;
    else if (labels.length) answers[question.question] = question.multiSelect ? labels : labels[0];
  }
  const complete = questions.length > 0 && questions.every((question) => answers[question.question] != null);
  const toggle = (question: { question: string; multiSelect: boolean }, label: string) => setPicked((all) => {
    const current = all[question.question] || [];
    const next = question.multiSelect ? (current.includes(label) ? current.filter((value) => value !== label) : [...current, label]) : [label];
    return { ...all, [question.question]: next };
  });
  return <div className="agent-approval agent-question-card" role="alert">
    <div className="agent-approval-head">Агент питає · {time(item.created_at)}</div>
    {questions.map((question, index) => <fieldset key={question.question} className="agent-question">
      <legend>{question.header || `Питання ${index + 1}`}{question.multiSelect ? " · кілька варіантів" : ""}</legend>
      <p className="agent-question-text">{question.question}</p>
      <div className="agent-options">
        {question.options.map((option) => {
          const chosen = (picked[question.question] || []).includes(option.label);
          return <label key={option.label} className={`agent-option ${chosen ? "chosen" : ""}`}>
            <input type={question.multiSelect ? "checkbox" : "radio"} name={`${item.id}-${index}`} checked={chosen}
              onChange={() => { toggle(question, option.label); if (!question.multiSelect) setOwn((all) => ({ ...all, [question.question]: "" })); }} />
            <span><b>{option.label}</b>{option.description && <small>{option.description}</small>}</span>
          </label>;
        })}
      </div>
      <input value={own[question.question] || ""} placeholder="Інша відповідь (своїми словами)" aria-label={`Своя відповідь: ${question.question}`}
        onChange={(event) => { const value = event.target.value; setOwn((all) => ({ ...all, [question.question]: value })); if (value && !question.multiSelect) setPicked((all) => ({ ...all, [question.question]: [] })); }} />
    </fieldset>)}
    <input value={reply} placeholder="Або напишіть агенту замість відповідей (необов'язково)" aria-label="Відповідь агенту своїми словами" onChange={(event) => setReply(event.target.value)} />
    <div className="agent-actions">
      <button className="danger" onClick={() => onDecide({ decision: "deny", message: "Людина не відповіла на питання" })}>Не відповідати</button>
      <button className="primary" disabled={!complete && !reply.trim()}
        onClick={() => onDecide({ decision: "allow", answers, ...(reply.trim() ? { response: reply.trim() } : {}) })}>Відповісти</button>
    </div>
  </div>;
}

type PlanEntry = { key: string; at: string; plan: string; state: "pending" | "approved" | "denied" | "closed"; note?: string; approval?: Row };
const PLAN_STATES: Record<PlanEntry["state"], string> = { pending: "чекає схвалення", approved: "схвалено", denied: "відхилено", closed: "без рішення" };

/** 1.61.0: the plans of the session, oldest first: from the conversation and the plan still waiting for a decision. */
function planEntries(info: AgentInfo | null): PlanEntry[] {
  const pending = info?.planApproval || null;
  const pendingCall = String(pending?.tool_use_id || "");
  const list: PlanEntry[] = ((info?.plans || []) as Row[]).map((item) => {
    const decision: Row | undefined = item.decision;
    const waiting = !!pending && pendingCall === String(item.id);
    const state: PlanEntry["state"] = waiting ? "pending" : decision ? (decision.decision === "allow" ? "approved" : "denied")
      : item.denied ? "denied" : item.result && !item.result.error ? "approved" : "closed";
    const note = decision?.decision === "deny" ? decision.message : item.denied || (decision?.mode_after === "acceptEdits" ? "з прийманням правок" : undefined);
    return { key: String(item.id || item.seq), at: String(item.at || ""), plan: String(item.input?.plan || ""), state, note, approval: waiting && pending ? pending : undefined };
  });
  if (pending?.input?.plan && !list.some((entry) => entry.approval)) {
    list.push({ key: `approval-${pending.id}`, at: String(pending.created_at || ""), plan: String(pending.input.plan), state: "pending", approval: pending });
  }
  return list;
}

/** 1.61.0: the panel «План» - the plan of the agent on the whole height right of the conversation; the decision at the bottom. */
function PlanPanel({ info, onClose, onDecide }: { info: AgentInfo | null; onClose: () => void; onDecide: (approval: string, body: Row) => Promise<unknown> }) {
  const entries = useMemo(() => planEntries(info), [info]);
  const [picked, setPicked] = useState<string>("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingKey = entries.find((entry) => entry.state === "pending")?.key || "";
  useEffect(() => { setPicked(""); setMessage(""); }, [pendingKey, entries.length]); // a new plan - show it
  const entry = entries.find((item) => item.key === picked) || entries[entries.length - 1];
  const decide = (body: Row) => {
    if (!entry?.approval) return;
    setBusy(true);
    onDecide(String(entry.approval.id), body).finally(() => setBusy(false));
  };
  return <aside className="agent-info agent-plan" aria-label="План">
    <header>
      <b>План</b>
      {entry && <span className={`agent-plan-state ${entry.state}`}>{PLAN_STATES[entry.state]}{entry.note ? `: ${entry.note}` : ""}</span>}
      <span className="spacer" />
      {entries.length > 1 && <select value={entry?.key} onChange={(event) => setPicked(event.target.value)} aria-label="Версія плану" title="Плани цієї сесії">
        {entries.map((item, index) => <option key={item.key} value={item.key}>Версія {index + 1} · {when(item.at)} · {PLAN_STATES[item.state]}</option>)}
      </select>}
      <button className="link close" onClick={onClose} title="Сховати план (іконка «План» угорі праворуч відкриє його знову)" aria-label="Сховати панель плану">✕</button>
    </header>
    <div className="agent-info-scroll agent-plan-body">
      {entry ? <Markdown text={entry.plan} /> : <p className="plugin-note">Агент ще не пропонував плану.</p>}
    </div>
    {entry?.state === "pending" && <footer className="agent-plan-decide">
      <input value={message} placeholder="Що змінити в плані (якщо відхиляєте)" aria-label="Що змінити в плані" onChange={(event) => setMessage(event.target.value)} />
      <div className="agent-actions">
        <button className="danger" disabled={busy} onClick={() => decide({ decision: "deny", message: message || "План не схвалено" })}>Відхилити</button>
        <button disabled={busy} onClick={() => decide({ decision: "allow", mode_after: "acceptEdits" })}>Схвалити й приймати правки</button>
        <button className="primary" disabled={busy} onClick={() => decide({ decision: "allow", mode_after: "default" })}>Схвалити план</button>
      </div>
    </footer>}
  </aside>;
}

function ApprovalCard({ item, taskId = "", onDecide }: { item: Row; taskId?: string; onDecide: (body: Row) => void }) {
  if (item.tool === "AskUserQuestion") return <QuestionCard item={item} onDecide={onDecide} />;
  return <ToolApprovalCard item={item} taskId={taskId} onDecide={onDecide} />;
}

/** 1.63.0 (вимога користувача 02.12): three ways to allow besides this one call - everything until the agent answers this
 * request, everything for the task (all its sessions, until taken back), and for ever - this kind of operation on this
 * resource (a rule, e.g. reading over HTTP from a host and the contour /PROD_SKI_HIRE/). */
function ToolApprovalCard({ item, taskId = "", onDecide }: { item: Row; taskId?: string; onDecide: (body: Row) => void }) {
  const [message, setMessage] = useState("");
  const plan = item.tool === "ExitPlanMode";
  const policy: Row | null = item.policy || null;
  const drafts: Row[] = policy?.suggest || [];
  const [remember, setRemember] = useState<Row | null>(null);
  const command = typeof item.input?.command === "string" ? String(item.input.command) : "";
  return <div className="agent-approval" role="alert">
    <div className="agent-approval-head">{plan ? "Агент пропонує план" : "Агент просить дозволу"} · <b>{toolTitle(item.tool)}</b> · {time(item.created_at)}</div>
    {item.description && !plan && <p>{item.description}</p>}
    {policy?.reason && <div className="agent-policy-why">
      <b>Чому питаю:</b> {policy.reason}
      {(policy.steps || []).length > 1 && <details><summary>Як вирішувала підсистема дозволів ({policy.steps.length})</summary>
        <PolicySteps steps={policy.steps} /></details>}
    </div>}
    {plan && item.input?.plan ? <div className="agent-approval-body"><Markdown text={String(item.input.plan)} /></div>
      : command ? <pre className="agent-command">{command}</pre>
      : <details className="agent-approval-input"><summary>Параметри виклику ({JSON.stringify(item.input || {}).length} симв.)</summary>
        <pre>{JSON.stringify(item.input, null, 2)}</pre></details>}
    {remember && <RuleDraft draft={remember} drafts={drafts} onChange={setRemember} />}
    {/* 1.66.0: оновлення бази, видалення, перейменування, гілки, XML-вивантаження - кожен раз окремим рішенням людини */}
    {!plan && item.grantable === false && item.tool !== "AskUserQuestion" && <small className="agent-policy-why">
      Небезпечна дія: дозволяється лише цей виклик - загальні й постійні дозволи на неї не діють (директиви DEV).</small>}
    <input value={message} placeholder={plan ? "Що змінити в плані (якщо відхиляєте)" : "Коментар агенту (необов'язково)"} onChange={(event) => setMessage(event.target.value)} />
    <div className="agent-actions">
      <button className="danger" onClick={() => onDecide({ decision: "deny", message: message || (plan ? "План не схвалено" : "") })}>Відхилити</button>
      {plan ? <>
        <button onClick={() => onDecide({ decision: "allow", mode_after: "acceptEdits" })}>Схвалити й приймати правки</button>
        <button className="primary" onClick={() => onDecide({ decision: "allow", mode_after: "default" })}>Схвалити план</button>
      </> : <>
        {item.grantable && !remember && <>
          <button onClick={() => onDecide({ decision: "allow", message, grant: "turn" })}
            title="Дозволити цей і всі наступні виклики, доки агент не відповість на поточне повідомлення (крім питань, плану, оновлення бази й небезпечних дій EDT)">Дозволити все в цьому запиті</button>
          <button onClick={() => onDecide({ decision: "allow", message, grant: "task" })}
            title={`Дозволити всі виклики ${taskId ? `усіх сесій задачі #${taskId}` : "цієї сесії"}, доки дозвіл не скасовано (крім питань, плану, оновлення бази й небезпечних дій EDT)`}>
            {taskId ? `Дозволити все для задачі #${taskId}` : "Дозволити все в цій сесії"}</button>
        </>}
        {drafts.length > 0 && !remember && <button onClick={() => setRemember({ ...drafts[0], contour: "*" })}
          title="Постійний дозвіл: правило на цей вид операції й цей ресурс (наприклад, читання з хоста й контуру) - надалі без питання">Дозволити назавжди…</button>}
        {remember && <button onClick={() => setRemember(null)}>Без правила</button>}
        <button className="primary" onClick={() => onDecide({ decision: "allow", message, ...(remember ? { remember } : {}) })}>
          {remember ? "Дозволити й зберегти правило" : "Дозволити"}</button>
      </>}
    </div>
  </div>;
}

/** A rule a person is about to save from an approval: what it matches and where it applies. */
const SCOPE_TITLES: Record<string, string> = { group: "вид операції", tool: "лише цей інструмент", server: "увесь сервер MCP", hook: "хук задачі",
  resource: "цей ресурс", host: "увесь хост" };

function RuleDraft({ draft, drafts = [], onChange }: { draft: Row; drafts?: Row[]; onChange: (draft: Row) => void }) {
  const index = Math.max(0, drafts.findIndex((item) => item.tool === draft.tool && item.pattern === draft.pattern));
  return <div className="agent-rule-draft">
    <b>Нове правило дозволу</b>
    {drafts.length > 1 && <label>На що <select value={index} aria-label="На що дозволити"
      onChange={(event) => onChange({ ...drafts[Number(event.target.value)], contour: draft.contour })}>
      {drafts.map((item, number) => <option key={number} value={number}>{item.scope ? `${SCOPE_TITLES[item.scope] || item.scope}: ` : ""}{item.title}</option>)}
    </select></label>}
    <label>Що дозволити <input value={draft.pattern || draft.tool || ""} aria-label="Шаблон правила"
      onChange={(event) => onChange(draft.kind === "tool" ? { ...draft, tool: event.target.value } : { ...draft, pattern: event.target.value })} /></label>
    <label>Де <select value={draft.contour === "*" ? "*" : ""} onChange={(event) => onChange({ ...draft, contour: event.target.value || undefined })}>
      <option value="*">у всіх контурах (універсальне)</option><option value="">лише в цьому контурі</option>
    </select></label>
    <small>{RULE_KINDS[draft.kind] || draft.kind}{draft.kind === "command" ? " - збіг за початком команди (слова; * - будь-яке слово)" : draft.kind === "path" ? " - glob шляху (** - будь-які теки)" : draft.kind === "hook" ? " - ідентифікатор хука (* - будь-який); діє для всіх задач, сесій і параметрів запиту"
      : draft.kind === "url" ? " - «GET хост/шлях»: лише читання (curl, Invoke-WebRequest/RestMethod без даних і без іншого методу); шлях - glob, ** - будь-що" : ""}</small>
  </div>;
}

export const RULE_KINDS: Record<string, string> = { tool: "інструмент", command: "команда", script: "скрипт", path: "шлях", regex: "вираз", hook: "хук задачі", url: "ресурс (HTTP)" };
export const DECISION_TITLES: Record<string, string> = { allow: "дозволити", ask: "спитати людину", deny: "заборонити" };

export function PolicySteps({ steps }: { steps: Row[] }) {
  return <ul className="agent-policy-steps">{steps.map((one, index) => <li key={index} className={`decision-${one.decision}`}>
    <span className="agent-policy-decision">{DECISION_TITLES[one.decision] || one.decision}</span>
    <span className="mono">{one.subject}</span> <em>{one.layer}{one.rule ? ` · ${one.rule}` : ""}{one.reason ? ` · ${one.reason}` : ""}</em>
  </li>)}</ul>;
}

/** The message field under the conversation; its mode and branch are set in the bar on top. */
export type Restored = { seq: number; prompt: string; images: Row[] };

/** 1.46.0 (вимога користувача 30.11): the messages written while the agent works, above the field, as in Claude -
 * each goes to the agent when the turn before it ends; «Надіслати зараз» interrupts the turn and sends it first,
 * «Редагувати» (or ↑ in the empty field) takes it back into the field, «×» drops it. */
function QueuePanel({ turns, sessionId, events, onNow, onEdit, onDrop }: {
  turns: Row[]; sessionId: string; events: Row[]; onNow: (turn: Row) => void; onEdit: (turn: Row) => void; onDrop: (turn: Row) => void;
}) {
  if (!turns.length) return null;
  const images = new Map(events.filter((event) => event.kind === "user" && event.data?.queued).map((event) => [event.turn_id, event.data.images || []]));
  return <section className="agent-queue" aria-label="Черга повідомлень">
    <header>У черзі: {turns.length} · підуть агенту по черзі, щойно він завершить поточний хід</header>
    <ol>{turns.map((turn, index) => <li key={turn.id}>
      <div className="agent-queue-text">
        <span className="agent-queue-no">{index + 1}</span>
        <span title={turn.prompt}>{String(turn.prompt || "").trim() || "(картинка без тексту)"}</span>
        {turn.mode ? <em>{MODE_TITLES[turn.mode] || turn.mode}</em> : null}
      </div>
      <MessageImages sessionId={sessionId} images={images.get(turn.id)} />
      <div className="agent-queue-actions">
        <button type="button" onClick={() => onNow(turn)} title="Зупинити поточний хід агента й надіслати це повідомлення негайно">↑ Надіслати зараз</button>
        <button type="button" onClick={() => onEdit(turn)} title="Забрати з черги в поле повідомлення для редагування (↑ у порожньому полі - останнє)">✎ Редагувати</button>
        <button type="button" className="link" onClick={() => onDrop(turn)} aria-label="Прибрати з черги" title="Прибрати з черги">×</button>
      </div>
    </li>)}</ol>
  </section>;
}

function Composer({ session, blocked, busy = false, forking, restore, onEditLast, onSubmit, onError }: {
  session: string; blocked: boolean; busy?: boolean; forking: boolean; restore?: Restored | null; onEditLast?: () => void;
  onSubmit: (prompt: string, images: Row[]) => void; onError: (message: string) => void;
}) {
  // 1.31.1: a draft per session - switching to «Змінені файли» or another tab of the application does not lose it
  const [prompt, setPrompt] = useDraftText(`session:${session}`);
  const attach = useImageAttach(onError, `session:${session}`);
  const ready = Boolean(prompt.trim() || attach.images.length);
  // 1.46.0: a message taken back from the queue («Редагувати», «Зупинити») comes into the field after what is written there
  const restoredSeq = useRef(0);
  useEffect(() => {
    if (!restore || restore.seq === restoredSeq.current) return;
    restoredSeq.current = restore.seq;
    setPrompt(prompt.trim() ? `${restore.prompt}\n\n${prompt}` : restore.prompt);
    if (restore.images.length) attach.put(restore.images as { name: string; media_type: string; data: string }[]);
    area.current?.focus();
  }, [restore]); // eslint-disable-line react-hooks/exhaustive-deps
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { // grows with the text up to ~8 lines, then scrolls inside
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [prompt]);
  const submit = () => {
    if (!ready || blocked) return;
    onSubmit(prompt, attach.payload());
    setPrompt("");
    attach.clear();
  };
  // 1.31.0: a picture is pasted (Ctrl+V), dropped on the field or attached with 📎, as in Claude
  return <form className={`agent-composer ${blocked ? "blocked" : ""} ${attach.dragging ? "dragging" : ""} ${attach.images.length ? "has-images" : ""}`}
    onSubmit={(event) => { event.preventDefault(); submit(); }} {...attach.drop}>
    <PendingImages images={attach.images} onRemove={attach.remove} />
    {attach.pickerInput}
    <button type="button" className="agent-attach" disabled={blocked} onClick={attach.pick} aria-label="Додати картинку"
      title="Додати картинку з файлу (або вставити Ctrl+V, або перетягнути в поле)">📎</button>
    <textarea ref={area} rows={1} value={prompt} disabled={blocked} aria-label="Повідомлення агенту" onPaste={attach.onPaste}
      placeholder={blocked ? "Агент працює - дочекайтеся відповіді або зупиніть його" : forking ? "Нова гілка розмови: що агент має зробити інакше… (Enter - надіслати, Shift+Enter - новий рядок, Ctrl+V - картинка)"
        : busy ? "Агент працює: повідомлення стане в чергу й піде агенту, щойно він завершить хід (Enter - у чергу, ↑ - редагувати останнє з черги)"
        : "Наступне повідомлення агенту… (Enter - надіслати, Shift+Enter - новий рядок, Ctrl+V - картинка)"}
      onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => {
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
        // 1.46.0: as in Claude - ↑ in an empty field takes the last queued message back for editing
        else if (event.key === "ArrowUp" && !prompt && !attach.images.length && onEditLast) { event.preventDefault(); onEditLast(); }
      }} />
    <button className="primary" type="submit" disabled={!ready || blocked} title={busy && !forking ? "Агент працює: повідомлення стане в чергу (Enter)" : "Enter (Shift+Enter - новий рядок)"}>{forking ? "Почати гілку" : busy ? "У чергу" : "Надіслати"}</button>
  </form>;
}

function FilesTab({ files }: { files: Row[] }) {
  if (!files.length) return <p className="plugin-note">Агент ще не змінював файлів (запис файлів і змінні виклики EDT).</p>;
  return <table className="dev-table">
    <thead><tr><th>Файл</th><th>Інструмент</th><th>Разів</th><th>Невдалих</th><th>Останній</th></tr></thead>
    <tbody>{files.map((file) => <tr key={file.path}><td className="mono">{file.path}</td><td>{toolTitle(file.tool)}</td><td>{file.count}</td>
      <td>{file.failed || ""}</td><td>{when(file.last_at)}</td></tr>)}</tbody>
  </table>;
}

function TimeTab({ drafts, session }: { drafts: Row[]; session: Row }) {
  const [copied, setCopied] = useState("");
  const comment = `Claude Code (ШІ): ${session.title}`;
  if (!drafts.length) return <p className="plugin-note">Активності ще немає.</p>;
  return <div>
    <p className="plugin-note">Чернетки записів часу: сума проміжків між подіями сесії, не довших за 30 хв (довші паузи не входять). У Bitrix24 нічого не записується - внесіть запис у задачі{session.task_id ? ` #${session.task_id}` : ""} самі.</p>
    <table className="dev-table">
      <thead><tr><th>Дата</th><th>Час</th><th>Проміжок</th><th>Коментар</th><th /></tr></thead>
      <tbody>{drafts.map((row) => <tr key={row.date}>
        <td>{new Date(row.date).toLocaleDateString("uk-UA")}</td><td><b>{row.hours}:{String(row.rest_minutes).padStart(2, "0")}</b></td>
        <td className="muted">{row.from}–{row.to}</td><td>{comment}</td>
        <td><button className="link" onClick={() => { navigator.clipboard?.writeText(`${row.hours}:${String(row.rest_minutes).padStart(2, "0")} ${comment}`).then(() => setCopied(row.date)).catch(() => setCopied("")); }}>{copied === row.date ? "скопійовано" : "копіювати"}</button></td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function TurnsTab({ turns }: { turns: Row[] }) {
  return <table className="dev-table">
    <thead><tr><th>Створено</th><th>Повідомлення</th><th>Режим</th><th>Стан</th><th>Ранер</th><th>Вартість</th></tr></thead>
    <tbody>{[...turns].reverse().map((turn) => <tr key={turn.id}>
      <td>{when(turn.created_at)}</td><td title={turn.prompt}>{String(turn.prompt).slice(0, 120)}</td><td>{MODE_TITLES[turn.mode] || turn.mode}</td>
      <td>{STATUS_TITLES[turn.status] || turn.status}{turn.waiting ? ` · ${turn.waiting}` : ""}{turn.error ? ` · ${turn.error}` : ""}</td><td>{turn.runner || "—"}</td><td>{usd(turn.cost_usd)}</td>
    </tr>)}</tbody>
  </table>;
}
