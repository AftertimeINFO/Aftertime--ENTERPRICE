import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useState } from "react";
import type { Row } from "../api";
import { MODE_TITLES, STATUS_TITLES, tokens, usd } from "./agentTranscript";
import { sessionWait } from "./devTasks";

/**
 * 1.22.0: the side panels of an agent tab - like the panel of the Claude app: what environment the agent works in,
 * its model and context, MCP servers, limits, cost and the files it changed; plus the resizable split and the
 * toggle icons on top right.
 */

/** Context window of the models of a Claude connection (Opus 5.5, Sonnet 5.5, Haiku 5.5, Fable: 1M tokens). */
export const CONTEXT_WINDOW = 1_000_000;

export type AgentInfo = {
  session: Row;
  init: Row | null;
  context: number | null;
  files: Row[];
  limits?: Row;
  subscription?: boolean;
  workDir?: string | null;
  turns: number;
  runner?: string | null;
  /** 1.61.0: the plans of the session (ExitPlanMode calls of the conversation) and the plan waiting for a decision */
  plans?: Row[];
  planApproval?: Row | null;
};

/** What the panel shows, from the session detail and its events (the last init of Claude Code, the last context size). */
export function agentInfo(detail: Row, events: Row[]): AgentInfo {
  let init: Row | null = null;
  let context: number | null = null;
  for (const event of events) {
    if (event.kind === "system" && event.data?.subtype === "init") init = event.data;
    if (event.kind === "context" && typeof event.data?.tokens === "number") context = event.data.tokens;
  }
  const turns: Row[] = detail.turns || [];
  const runner = [...turns].reverse().find((turn) => turn.runner)?.runner || null;
  return { session: detail.session, init, context, files: detail.files || [], limits: detail.limits, subscription: detail.subscription,
    workDir: detail.work_dir || null, turns: turns.length, runner };
}

export function contextShare(tokensUsed: number | null, windowSize = CONTEXT_WINDOW): number | null {
  return tokensUsed === null ? null : Math.min(100, Math.round((tokensUsed / windowSize) * 100));
}

const WIDTHS = "aftertime.agents.tab-widths";
export const PANEL_MIN = 260;
const DEFAULT_WIDTHS: Record<string, number> = { task: 420, info: 300, stages: 340, plan: 560 };

export function storedWidths(): Record<string, number> {
  try { return { ...DEFAULT_WIDTHS, ...JSON.parse(window.localStorage.getItem(WIDTHS) || "{}") }; } catch { return { ...DEFAULT_WIDTHS }; }
}

export function keepWidths(widths: Record<string, number>) {
  try { window.localStorage.setItem(WIDTHS, JSON.stringify(widths)); } catch { /* not kept: fine */ }
}

/** A panel width within its limits: not narrower than PANEL_MIN, not wider than 70% of the page. */
export function clampWidth(width: number, page: number): number {
  return Math.round(Math.max(PANEL_MIN, Math.min(width, Math.max(PANEL_MIN, page * 0.7))));
}

/** The handle between the conversation and a panel on its right: drag, arrows (Shift - faster), double click - default. */
export function PanelSplitter({ label, width, onWidth, onReset }: { label: string; width: number; onWidth: (width: number) => void; onReset: () => void }) {
  const [dragging, setDragging] = useState(false);
  const page = () => document.querySelector(".agents-tab-page")?.getBoundingClientRect().width || window.innerWidth;
  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const from = event.clientX, base = width;
    setDragging(true);
    const move = (next: PointerEvent) => onWidth(clampWidth(base + (from - next.clientX), page()));
    const stop = () => { setDragging(false); handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", stop); };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 64 : 16;
    if (event.key === "ArrowLeft") { event.preventDefault(); onWidth(clampWidth(width + step, page())); }
    if (event.key === "ArrowRight") { event.preventDefault(); onWidth(clampWidth(width - step, page())); }
  };
  return <div className={`agents-splitter ${dragging ? "dragging" : ""}`} role="separator" aria-orientation="vertical" tabIndex={0}
    aria-label={`Ширина панелі «${label}»`} aria-valuenow={width} aria-valuemin={PANEL_MIN}
    title="Перетягніть, щоб змінити ширину (подвійний клік - типова ширина)" onPointerDown={start} onKeyDown={key} onDoubleClick={onReset} />;
}

/**
 * The toggle icons of the side panels (top right of the agent tab). 1.61.0: always the same four icons in the same
 * order (a panel not available yet - the icon is disabled), so they never move when a panel or the task appears.
 */
export function PanelToggles({ task, info, hasTask, onTask, onInfo, stages, onStages, plan, hasPlan, planWaiting, onPlan }: {
  task: boolean; info: boolean; hasTask: boolean; onTask: () => void; onInfo: () => void;
  /** 1.32.0: the panel «Стадії» (plugin «Хуки задач») - only for a session with a task */
  stages?: boolean; onStages?: () => void;
  /** 1.61.0: the panel «План» - the plan of the agent, also after it was approved */
  plan?: boolean; hasPlan?: boolean; planWaiting?: boolean; onPlan?: () => void;
}) {
  return <span className="agents-panel-toggles" role="group" aria-label="Бічні панелі">
    <button type="button" className={`icon-toggle ${plan ? "on" : ""} ${planWaiting ? "attn" : ""}`} aria-pressed={!!plan} onClick={onPlan}
      disabled={!hasPlan || !onPlan} aria-label="Панель плану"
      title={!hasPlan ? "Агент ще не пропонував плану" : planWaiting ? "План чекає вашого схвалення" : plan ? "Сховати план" : "Показати план агента"}>
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M5 2.5h6M5.5 1.5h5v2h-5z M3 2.5h1.5M11.5 2.5H13v12H3v-12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /><path d="M5 7l1 1 2-2M5 11l1 1 2-2M9.5 7.5h2M9.5 11.5h2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    <button type="button" className={`icon-toggle ${stages ? "on" : ""}`} aria-pressed={!!stages} onClick={onStages} disabled={!hasTask || !onStages}
      title={!hasTask ? "Сесія без задачі: стадій немає" : stages ? "Сховати стадії задачі" : "Показати стадії задачі (Розробка, Оновлення, Закриття)"} aria-label="Панель стадій">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="3" cy="3.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="3" cy="8" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="3" cy="12.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M3 5.1v1.3M3 9.6v1.3M6.5 3.5h7M6.5 8h7M6.5 12.5h5" stroke="currentColor" strokeWidth="1.3" /></svg>
    </button>
    <button type="button" className={`icon-toggle ${task ? "on" : ""}`} aria-pressed={task} onClick={onTask} disabled={!hasTask}
      title={!hasTask ? "Сесія без задачі Bitrix24" : task ? "Сховати задачу" : "Показати задачу"} aria-label="Панель задачі">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z M9.5 1.5V5H13 M6 8h5M6 10.5h5M6 13h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>
    </button>
    <button type="button" className={`icon-toggle ${info ? "on" : ""}`} aria-pressed={info} onClick={onInfo}
      title={info ? "Сховати відомості про агента" : "Показати відомості про агента"} aria-label="Панель агента">
      <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M10 2.5v11M11.8 5.5h1M11.8 7.5h1M11.8 9.5h1" stroke="currentColor" strokeWidth="1.3" /></svg>
    </button>
  </span>;
}

function Section({ title, extra, children, open = true }: { title: string; extra?: ReactNode; children: ReactNode; open?: boolean }) {
  return <details className="agent-info-section" open={open}>
    <summary><span>{title}</span>{extra && <span className="agent-info-extra">{extra}</span>}</summary>
    <div className="agent-info-body">{children}</div>
  </details>;
}

function Line({ icon, children, title }: { icon: string; children: ReactNode; title?: string }) {
  return <div className="agent-info-line" title={title}><span className="agent-info-icon" aria-hidden="true">{icon}</span><span>{children}</span></div>;
}

const short = (path: string) => { const parts = String(path || "").split(/[\\/]/).filter(Boolean); return parts.slice(-2).join("/") || path; };

/** The panel «Агент»: the state of the agent at a glance, like the side panel of the Claude app. */
export function AgentInfoPanel({ info, onClose }: { info: AgentInfo | null; onClose: () => void }) {
  const [allFiles, setAllFiles] = useState(false);
  if (!info) return <aside className="agent-info" aria-label="Агент"><p className="plugin-note">Завантаження…</p></aside>;
  const { session, init } = info;
  const share = contextShare(info.context);
  const servers: Row[] = init?.mcp_servers || [];
  const connected = servers.filter((item) => item.status === "connected").length;
  const files = allFiles ? info.files : info.files.slice(0, 6);
  const windows: Row[] = info.limits?.windows || [];
  return <aside className="agent-info" aria-label="Агент">
    <header>
      <b>Агент</b>
      <span className={`agent-pill status-${session.status} ${sessionWait(session) ? `wait-${sessionWait(session)}` : ""}`} title={session.waiting || undefined}><span className={`agent-dot status-${session.status} ${sessionWait(session) ? `wait-${sessionWait(session)}` : ""}`} aria-hidden="true" />{STATUS_TITLES[session.status] || session.status}</span>
      <span className="spacer" />
      <button className="link close" onClick={onClose} title="Сховати панель" aria-label="Сховати панель агента">✕</button>
    </header>
    <div className="agent-info-scroll">
      <Section title="Середовище">
        <Line icon="▣" title="Контур Aftertime">{session.contour_title || session.contour}</Line>
        <Line icon="▤" title="Робоча тека агента (cwd)">{init?.cwd || "—"}</Line>
        {info.workDir && <Line icon="▥" title="Тека тимчасових файлів задачі">{info.workDir}</Line>}
        <Line icon="⇆" title="Підключення">{session.connection || "типове"}{info.runner ? ` · ранер ${info.runner}` : ""}</Line>
        {init?.claude_code_version && <Line icon="◇" title="Версія Claude Code">Claude Code {init.claude_code_version}</Line>}
      </Section>
      <Section title="Модель">
        <Line icon="✦">{session.model || init?.model || "типова"}{session.effort ? ` · effort ${session.effort}` : ""}</Line>
        <Line icon="⚑" title="Режим наступного повідомлення">{MODE_TITLES[session.mode] || session.mode}</Line>
      </Section>
      <Section title="Контекст" extra={share !== null ? `${share}%` : "—"}>
        {share !== null ? <>
          <div className="agent-info-bar" role="meter" aria-valuenow={share} aria-valuemin={0} aria-valuemax={100} aria-label="Заповнення контексту">
            <i className={share >= 80 ? "high" : share >= 50 ? "mid" : ""} style={{ width: `${share}%` }} /></div>
          <small>{tokens(info.context || 0)} з {tokens(CONTEXT_WINDOW)} токенів останнього виклику</small>
        </> : <small>З'явиться після першої відповіді агента (ранер 0.5.0+).</small>}
      </Section>
      <Section title="Підключення MCP" extra={servers.length ? `${connected} з ${servers.length}` : "—"} open={false}>
        {servers.length ? servers.map((item) => <Line key={item.name} icon={item.status === "connected" ? "●" : "○"} title={item.status}>
          <span className={`mcp-${item.status === "connected" ? "on" : "off"}`}>{item.name}</span> <small>{item.status}</small></Line>)
          : <small>Ще не відомо: агент ще не стартував.</small>}
        {init?.tools ? <small>Інструментів: {init.tools}</small> : null}
      </Section>
      {windows.length > 0 && <Section title="Ліміти Claude">
        {windows.map((item) => <Line key={item.window} icon={item.status === "rejected" ? "■" : item.status === "allowed_warning" ? "▲" : "●"}>
          {item.title}: {typeof item.utilization === "number" ? `${Math.round(item.utilization * 100)}%` : item.status === "rejected" ? "вичерпано" : "у межах"}
          {item.resets_at ? ` · скидання ${new Date(item.resets_at).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}
        </Line>)}
      </Section>}
      <Section title="Витрати">
        <Line icon="$" title={info.subscription ? "Підписка Claude: оцінка за цінами API, не списання" : "Вартість за цінами API"}>
          {info.subscription ? "≈ " : ""}{usd(session.cost_usd)}{info.subscription ? " за цінами API" : ""}</Line>
        <Line icon="#">{tokens(session.input_tokens)} вх. · {tokens(session.output_tokens)} вих. · {tokens(session.cache_read_tokens)} з кешу</Line>
        <Line icon="↻">{info.turns} повідомлень · {session.agent_turns || 0} кроків агента</Line>
      </Section>
      <Section title="Змінені файли" extra={String(info.files.length)}>
        {info.files.length ? <ul className="agent-info-files">{files.map((file) => <li key={file.path} title={`${file.path}\n${file.tool} · ${file.count}×`}>
          <span aria-hidden="true">‹/›</span><span className="mono">{short(file.path)}</span>{file.failed ? <em>помилка</em> : null}</li>)}</ul>
          : <small>Агент ще нічого не змінював.</small>}
        {info.files.length > 6 && <button className="link" onClick={() => setAllFiles(!allFiles)}>{allFiles ? "Згорнути" : `Показати всі (${info.files.length})`}</button>}
      </Section>
    </div>
  </aside>;
}
