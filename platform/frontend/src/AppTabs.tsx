import { useEffect, useRef, useState } from "react";
import { api, type Row } from "./api";
import { BpmnEditor } from "./BpmnEditor";
import type { ReplayRequest } from "./E2ePanel";
import { MatrixIcon } from "./plugins/devportal";
import { waitTitle, type AgentMark } from "./plugins/devTasks";

/**
 * Tabs of the application (env_ai_dev#8): the section picked in the top menu is always the first tab;
 * a test, a process or a replay of a recorded run opens a tab of its own next to it, so several can be
 * kept open and switched between without losing where each one is.
 */
export type AppTab =
  | { key: string; kind: "test"; title: string; testId: string }
  | { key: string; kind: "process"; title: string; versionId: string }
  | { key: string; kind: "replay"; title: string; versionId: string; runId: string }
  /** 1.15.1: an agent session of the plugin «Агенти ШІ» in a tab of its own. */
  /** 1.19.0: `mark` - the agent icon of the tab (blue / falling digits while it works / red while it waits for a person). */
  | { key: string; kind: "agent"; title: string; sessionId: string; mark?: AgentMark }
  /** 1.29.0: the settings of a new agent (task, contour, model, the first message) in a tab of their own;
   * once started, the tab becomes the tab of the session. */
  | { key: string; kind: "agent-new"; title: string; taskId?: string; taskTitle?: string }
  /** 1.60.0: a section of the top menu (Контури, Розробка…) in a tab of its own - one per section; it keeps where the
   * person was in it (`id` - the test of «Тести»/«Підготовка», `tab` - the inner tab) and shows the main page. */
  | { key: string; kind: "section"; title: string; mode: string; id?: string | null; tab?: string | null };

/** 1.60.0: the key of a section's tab. */
export const sectionKey = (mode: string) => `section:${mode}`;

/** 1.60.0: the icon of every section - its tab is told apart at a glance. */
export const SECTION_ICON: Record<string, string> = {
  model: "◎", process: "⬡", events: "ϟ", participants: "⚇", tests: "☑", results: "▦", prep: "⚙", api: "⇄",
  contours: "◫", pipelines: "⛓", dev: "⌨", edt: "{ }",
};

/** 1.29.0: the key of a new agent's tab - one per task (a second click shows the same tab), one without a task. */
export const newAgentKey = (taskId?: string) => `agent-new:${taskId || "-"}`;
export const newAgentTitle = (taskId?: string) => taskId ? `Новий агент #${taskId}` : "Новий агент";

export const MAIN_TAB = "main";
const STORE = "aftertime.app-tabs";

const REMOVED_SECTIONS = ["model", "events", "participants"];

export function loadTabs(): { tabs: AppTab[]; active: string } {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORE) || "null");
    if (stored && Array.isArray(stored.tabs)) {
      const tabs = (stored.tabs.filter((tab: Row) => tab && typeof tab.key === "string" && ["test", "process", "replay", "agent", "agent-new", "section"].includes(tab.kind))
        // 1.98.0: the sections «Модель», «Події», «Учасники та процеси» were removed; «BPMN 2.0» is now «Процес BPMN»
        .filter((tab: Row) => !(tab.kind === "section" && REMOVED_SECTIONS.includes(tab.mode)))
        .map((tab: Row) => tab.kind === "section" && tab.mode === "process" ? { ...tab, title: "Процес BPMN" } : tab)) as AppTab[];
      return { tabs, active: tabs.some((tab) => tab.key === stored.active) ? stored.active : MAIN_TAB };
    }
  } catch { /* no storage in this browser: start with the section only */ }
  return { tabs: [], active: MAIN_TAB };
}

export function saveTabs(tabs: AppTab[], active: string) {
  try { window.localStorage.setItem(STORE, JSON.stringify({ tabs, active })); } catch { /* not kept: fine */ }
}

type BarProps = {
  tabs: AppTab[];
  active: string;
  onActivate: (key: string) => void;
  onClose: (key: string) => void;
  /** 1.75.0: a tab dragged onto another - put before (``after`` false) or after it. */
  onMove?: (key: string, target: string, after: boolean) => void;
};

/** 1.75.0: how the tabs fit the width - «fit»: every tab narrows so all are on the screen; «scroll»: tabs keep their
 * width and the bar scrolls (a scroll bar under the tabs, the mouse wheel scrolls it too). Kept in this browser. */
export type TabsFit = "fit" | "scroll";
const FIT_STORE = "aftertime.app-tabs-fit";
function loadFit(): TabsFit {
  try { return window.localStorage.getItem(FIT_STORE) === "scroll" ? "scroll" : "fit"; } catch { return "fit"; }
}

const ICON: Record<AppTab["kind"], string> = { test: "▤", process: "◇", replay: "▶", agent: "✦", "agent-new": "✦", section: "▣" };

/** 1.19.2: the state of an agent tab - its colour, and the same in words for the tooltip and a screen reader. */
function agentState(tab: AppTab): { css: string; words: string } {
  if (tab.kind !== "agent" || !tab.mark) return { css: "", words: "" };
  if (tab.mark.asking) return { css: "agent-asking", words: "агент чекає вашої відповіді" };
  if (tab.mark.running) return { css: "agent-running", words: "агент працює" };
  if (tab.mark.waiting) return { css: `agent-wait-${tab.mark.waiting}`, words: waitTitle(tab.mark.waiting) };
  // 1.38.0: the task is closed (Bitrix24: completed or waiting for the creator's control) - green
  // 1.48.0: closed by the hook, but the creator has not approved it yet - the icon blinks
  if (tab.mark.state === "done" && tab.mark.control) return { css: "agent-done agent-control", words: "задачу закрито, чекає затвердження постановником" };
  if (tab.mark.state === "done") return { css: "agent-done", words: "задачу закрито" };
  // 1.34.0: the agent ended its turn and does nothing - its icon blinks
  if (tab.mark.finished) return { css: "agent-idle agent-finished", words: "агент завершив роботу і чекає наступного повідомлення" };
  return { css: "agent-idle", words: "агент чекає повідомлення" };
}

/** 1.60.0: every section of the top menu is a tab of its own (no common first tab any more). */
export function AppTabsBar({ tabs, active, onActivate, onClose, onMove }: BarProps) {
  const [fit, setFit] = useState<TabsFit>(loadFit);
  const changeFit = () => {
    const next: TabsFit = fit === "fit" ? "scroll" : "fit";
    setFit(next);
    try { window.localStorage.setItem(FIT_STORE, next); } catch { /* not kept: fine */ }
  };
  // 1.75.0: tabs are moved by dragging; the line shows where the tab goes
  const [dragged, setDragged] = useState<string | null>(null), [drop, setDrop] = useState<{ key: string; after: boolean } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // the chosen tab is scrolled into sight (scroll mode, or a tab opened at the end)
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(".app-tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, fit, tabs.length]);
  const side = (event: React.DragEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX > box.left + box.width / 2;
  };
  const fitTitle = fit === "fit" ? "Вкладки стиснуто, щоб усі були на екрані. Натисніть - повна ширина й прокрутка"
    : "Вкладки повної ширини з прокруткою. Натисніть - стиснути, щоб усі були на екрані";
  return <nav className={`app-tabs fit-${fit}`} aria-label="Відкриті вкладки">
    <div className="app-tabs-list" role="tablist" ref={list}
      onWheel={(event) => { const el = list.current; if (fit === "scroll" && el && Math.abs(event.deltaY) > Math.abs(event.deltaX)) el.scrollLeft += event.deltaY; }}>
    {tabs.map((tab) => { const state = agentState(tab); const label = state.words ? `${tab.title} - ${state.words}` : tab.title;
      const mark = drop?.key === tab.key && dragged !== tab.key ? (drop.after ? "drop-after" : "drop-before") : "";
      return <span key={tab.key} className={`app-tab kind-${tab.kind} ${state.css} ${active === tab.key ? "active" : ""} ${dragged === tab.key ? "dragging" : ""} ${mark}`}
      draggable={Boolean(onMove)}
      onDragStart={(event) => { setDragged(tab.key); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", tab.key); }}
      onDragOver={(event) => { if (!dragged) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; const after = side(event);
        if (drop?.key !== tab.key || drop.after !== after) setDrop({ key: tab.key, after }); }}
      onDrop={(event) => { event.preventDefault(); if (dragged && dragged !== tab.key) onMove?.(dragged, tab.key, side(event)); setDragged(null); setDrop(null); }}
      onDragEnd={() => { setDragged(null); setDrop(null); }}
      onAuxClick={(event) => { if (event.button === 1) onClose(tab.key); }}>
      <button role="tab" aria-selected={active === tab.key} title={label} aria-label={label} onClick={() => onActivate(tab.key)}>
        {tab.kind === "agent" && tab.mark ? <MatrixIcon mark={tab.mark} /> : <i aria-hidden="true">{tab.kind === "section" ? SECTION_ICON[tab.mode] || ICON.section : ICON[tab.kind]}</i>}{tab.title}
      </button>
      <button className="app-tab-close" aria-label={`Закрити вкладку ${tab.title}`} title="Закрити вкладку" onClick={() => onClose(tab.key)}>✕</button>
    </span>; })}
    </div>
    <button className="app-tabs-fit" onClick={changeFit} title={fitTitle} aria-label={fitTitle} aria-pressed={fit === "scroll"}>
      {fit === "fit"
        ? <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1.5 4.5h4v7h-4zM6 4.5h4v7H6zM10.5 4.5h4v7h-4z" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
        : <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M1.5 3.5h9v6h-9z" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M1.5 13h13" stroke="currentColor" strokeWidth="1.3" /><path d="M3 13h5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /><path d="M12.5 5l2 1.5-2 1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>}
    </button>
  </nav>;
}

type ProcessProps = {
  versionId: string;
  replay?: ReplayRequest | null;
  shown: boolean;
  onError: (message: string) => void;
  onOpenReport?: (launchId: string) => void;
  /** Opens this process in the BPMN section (to edit a draft copy and so on). */
  onOpenInSection?: (workflow: Row) => void;
};

/** A process in a tab of its own; with ``replay`` the recorded run is replayed as soon as it opens. */
export function ProcessTabPage({ versionId, replay, shown, onError, onOpenReport, onOpenInSection }: ProcessProps) {
  const [workflow, setWorkflow] = useState<Row | null>(null);
  useEffect(() => {
    setWorkflow(null);
    api.workflow(versionId).then(setWorkflow).catch((error) => onError(String(error)));
  }, [versionId, onError]);
  // The diagram cannot be laid out in a hidden tab: a tab restored in the background opens when first shown.
  const [seen, setSeen] = useState(shown);
  useEffect(() => { if (shown) setSeen(true); }, [shown]);
  if (!workflow || !seen) return <div className="process-tab-page"><p className="process-tab-loading">Завантаження процесу…</p></div>;
  return <div className="process-tab-page">
    <div className="process-tab-head">
      <b>{workflow.version?.name}</b>
      <span>v{workflow.version?.version} · {workflow.version?.status}</span>
      {onOpenInSection && <button onClick={() => onOpenInSection(workflow)}>Відкрити в розділі BPMN</button>}
    </div>
    <BpmnEditor workflow={workflow} immutable={workflow.version?.status !== "draft"} shown={shown}
      onSaved={setWorkflow} onValidation={() => {}} onError={onError} onOpenReport={onOpenReport} replayRequest={replay || null} />
  </div>;
}
