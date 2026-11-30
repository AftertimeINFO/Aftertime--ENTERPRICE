import { useEffect, useState } from "react";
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
  | { key: string; kind: "agent-new"; title: string; taskId?: string; taskTitle?: string };

/** 1.29.0: the key of a new agent's tab - one per task (a second click shows the same tab), one without a task. */
export const newAgentKey = (taskId?: string) => `agent-new:${taskId || "-"}`;
export const newAgentTitle = (taskId?: string) => taskId ? `Новий агент #${taskId}` : "Новий агент";

export const MAIN_TAB = "main";
const STORE = "aftertime.app-tabs";

export function loadTabs(): { tabs: AppTab[]; active: string } {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORE) || "null");
    if (stored && Array.isArray(stored.tabs)) {
      const tabs = stored.tabs.filter((tab: Row) => tab && typeof tab.key === "string" && ["test", "process", "replay", "agent", "agent-new"].includes(tab.kind)) as AppTab[];
      return { tabs, active: tabs.some((tab) => tab.key === stored.active) ? stored.active : MAIN_TAB };
    }
  } catch { /* no storage in this browser: start with the section only */ }
  return { tabs: [], active: MAIN_TAB };
}

export function saveTabs(tabs: AppTab[], active: string) {
  try { window.localStorage.setItem(STORE, JSON.stringify({ tabs, active })); } catch { /* not kept: fine */ }
}

type BarProps = {
  mainTitle: string;
  tabs: AppTab[];
  active: string;
  onActivate: (key: string) => void;
  onClose: (key: string) => void;
};

const ICON: Record<AppTab["kind"], string> = { test: "▤", process: "◇", replay: "▶", agent: "✦", "agent-new": "✦" };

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

export function AppTabsBar({ mainTitle, tabs, active, onActivate, onClose }: BarProps) {
  return <nav className="app-tabs" role="tablist" aria-label="Відкриті вкладки">
    <button role="tab" aria-selected={active === MAIN_TAB} className={`app-tab main ${active === MAIN_TAB ? "active" : ""}`} onClick={() => onActivate(MAIN_TAB)}>
      {mainTitle}
    </button>
    {tabs.map((tab) => { const state = agentState(tab); const label = state.words ? `${tab.title} - ${state.words}` : tab.title;
      return <span key={tab.key} className={`app-tab kind-${tab.kind} ${state.css} ${active === tab.key ? "active" : ""}`}
      onAuxClick={(event) => { if (event.button === 1) onClose(tab.key); }}>
      <button role="tab" aria-selected={active === tab.key} title={label} aria-label={label} onClick={() => onActivate(tab.key)}>
        {tab.kind === "agent" && tab.mark ? <MatrixIcon mark={tab.mark} /> : <i aria-hidden="true">{ICON[tab.kind]}</i>}{tab.title}
      </button>
      <button className="app-tab-close" aria-label={`Закрити вкладку ${tab.title}`} title="Закрити вкладку" onClick={() => onClose(tab.key)}>✕</button>
    </span>; })}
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
