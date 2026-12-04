import { UpdateNotice } from "./UpdateNotice";
import { useCallback, useEffect, useState } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { api, storedEnvironment, storeEnvironment, type PortContract, type Row, type Workspace } from "./api";
import { BpmnEditor } from "./BpmnEditor";
import { processCatalog, processIdOf } from "./testBindings";
import { AppTabsBar, MAIN_TAB, ProcessTabPage, loadTabs, newAgentKey, newAgentTitle, saveTabs, sectionKey, type AppTab } from "./AppTabs";
import { defaultProcess, hasSystemModel, inPack, readStoredPack, selectablePacks, storePack } from "./packs";
import { ResultsView } from "./ResultsView";
import { TestsView } from "./TestsView";
import { ErrorBoundary } from "./ui";
import { parseRoute, routeHash } from "./testsCatalog";

// 1.99.0 (вимога користувача 04.12): «EDT» (модуль «EDT (веб)») - розділ верхнього меню поруч із «Розробка»
// 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): «Доступ» - roles, invitations, people (an administrator of the stand)
type Mode = "architecture" | "process" | "tests" | "results" | "prep" | "api" | "contours" | "pipelines" | "dev" | "edt" | "itsm" | "access";
const MODE_TITLE: Record<Mode, string> = { architecture: "Архітектура", process: "Процес BPMN", tests: "Тести", results: "Результати", prep: "Підготовка", api: "API-тести", contours: "Контури", pipelines: "Пайплайни", dev: "Розробка", edt: "EDT", itsm: "ITSM", access: "Доступ" };
const MODES: Mode[] = ["architecture", "process", "tests", "results", "prep", "api", "contours", "pipelines", "dev", "edt", "itsm", "access"];
// the order in which a person without the first sections lands on a section of the menu
const MENU_ORDER: Mode[] = ["architecture", "tests", "results", "api", "contours", "pipelines", "prep", "dev", "edt", "itsm", "access"];
import { type EventProgram } from "./eventDesigner";
import { DEFAULT_SCENARIO_ID } from "./startup";
import { UserMenu } from "./auth/UserMenu";
import { AccessView } from "./auth/AccessView";
import { MODE_SECTION, canSee, endPreview, isStandAdmin, useAuthStatus } from "./auth/access";
import { StandPrepView } from "./StandPrepView";
import { ApiTestsView } from "./ApiTestsView";
import { EnvironmentsView } from "./EnvironmentsView";
import { GitlabBadge, PipelinesView } from "./PipelinesView";
import { DevSection } from "./plugins/DevSection";
import { PluginPage } from "./plugins/PluginPage";
import { AgentSessionTab, NewAgentTab } from "./plugins/agents";
import type { PluginTab } from "./plugins/pluginApi";
import type { AgentMark } from "./plugins/devTasks";

const palette: Record<string, string> = {
  resource: "#64d8cb",
  gas: "#77bdfb",
  generation: "#f0bd63",
  substation: "#d899ff",
  line: "#ff8f72",
  grid: "#b7f34a",
  end_product: "#f3f3f0",
  start: "#64d8cb",
  event_trigger: "#ff8f72",
  python_action: "#d899ff",
  resource_operation: "#f0bd63",
  wait: "#77bdfb",
  component_command: "#b7f34a",
  metric_check: "#70d6ff",
  success: "#82e072",
  failure: "#ff786d",
};
const clock = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("uk-UA", {
        timeZone: "Europe/Kyiv",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
function GraphNode({ data, selected }: any) {
  const inputs = (data.ports || []).filter((port: PortContract) => port.direction !== "output"),
    outputs = (data.ports || []).filter((port: PortContract) => port.direction !== "input");
  return (
    <div
      className={`model-node ${selected ? "selected" : ""} ${data.online === false ? "offline" : ""}`}
      style={{ "--node": palette[data.category] || "#b7f34a" } as any}
    >
      {data.eventBackground && <Handle className="event-target-handle" type="target" id="event-target" position={Position.Top} />}
      {inputs.map((port: PortContract, index: number) => <Handle className={`typed-port domain-${port.domain.replaceAll(".", "-")}`} title={`${port.name} · ${port.domain}`} type="target" id={port.key} position={Position.Left} style={{ top: `${((index + 1) * 100) / (inputs.length + 1)}%` }} key={`in-${port.key}`} />)}
      <small>
        {data.level || "FLOW"} · {data.category}
      </small>
      <b>{data.label}</b>
      <span>
        {data.online === false
          ? "ВІДКЛЮЧЕНО"
          : data.output || data.eventType || "готовий"}
      </span>
      <div className="node-port-summary">
        {inputs.map((port: PortContract) => <em title={`${port.domain} · ${port.quantity}`} key={`summary-in-${port.key}`}>→ {port.name}</em>)}
        {outputs.map((port: PortContract) => <em title={`${port.domain} · ${port.quantity}`} key={`summary-out-${port.key}`}>{port.name} →</em>)}
      </div>
      <div className="node-domains">{[...new Set((data.ports || []).map((port: PortContract) => port.domain))].map((domain: any) => <em key={domain}>{domain}</em>)}</div>
      {outputs.map((port: PortContract, index: number) => <Handle className={`typed-port domain-${port.domain.replaceAll(".", "-")}`} title={`${port.name} · ${port.domain}`} type="source" id={port.key} position={Position.Right} style={{ top: `${((index + 1) * 100) / (outputs.length + 1)}%` }} key={`out-${port.key}`} />)}
    </div>
  );
}
const bpmnSymbols: Record<string, string> = {
  event_trigger: "✉",
  timer: "◷",
  condition: "×",
  parallel_split: "+",
  join: "+",
  python_action: "≡",
  resource_operation: "▤",
  component_command: "⚙",
  metric_check: "◇",
  manual_command: "✋",
};
function BpmnNode({ data, selected }: any) {
  const kind = String(data.category || "task"),
    isStart = kind === "start",
    isEnd = kind === "success" || kind === "failure",
    isGateway = ["condition", "parallel_split", "join"].includes(kind),
    isIntermediate = ["event_trigger", "timer", "wait"].includes(kind),
    family = isStart || isEnd || isIntermediate ? "event" : isGateway ? "gateway" : "task";
  return <div className={`bpmn-node bpmn-${family} bpmn-kind-${kind} ${selected ? "selected" : ""}`}>
    {!isStart && <Handle className="bpmn-handle" type="target" id="in" position={Position.Left} />}
    <div className="bpmn-shape" aria-label={`${kind}: ${data.label}`}>
      {family === "task" && <small>{bpmnSymbols[kind] || ""}</small>}
      {family !== "task" && <strong>{isEnd ? "" : bpmnSymbols[kind] || ""}</strong>}
      {family === "task" && <b>{data.label}</b>}
    </div>
    {family !== "task" && <div className="bpmn-label"><b>{data.label}</b><span>{data.eventType || kind}</span></div>}
    {family === "task" && data.eventType && <span className="bpmn-event-type">{data.eventType}</span>}
    {!isEnd && <Handle className="bpmn-handle" type="source" id="out" position={Position.Right} />}
  </div>;
}
function EventTriggerNode({ data, selected }: any) {
  return <div className={`event-trigger-node ${selected ? "selected" : ""} ${data.enabled ? "" : "disabled"}`}><small>ТРИГЕР ПОДІЇ</small><b>{data.label}</b><span>{data.eventType}</span><Handle type="source" id="next" position={Position.Right} /></div>;
}
function EventActionNode({ data, selected }: any) {
  return <div className={`event-action-node ${selected ? "selected" : ""}`}><Handle type="target" id="previous" position={Position.Left} /><small>ДІЯ {data.sequence}</small><b>{data.label}</b><span>{data.targetId ? "ціль підключено" : data.actionType === "event.emit" ? "системна дія" : "оберіть ціль"}</span><Handle type="source" id="next" position={Position.Right} /><Handle className="event-action-target-handle" type="source" id="target-link" position={Position.Bottom} /></div>;
}
function EventConnectionNode({ data, selected }: any) {
  return <div className={`event-connection-node ${selected ? "selected" : ""}`}><Handle type="target" id="event-target" position={Position.Top} /><small>ЗВ’ЯЗОК</small><b>{data.label}</b></div>;
}
const nodeTypes = { lab: GraphNode, workflow: BpmnNode, eventTrigger: EventTriggerNode, eventAction: EventActionNode, eventConnection: EventConnectionNode };

export default function App() {
  // 1.101.0: the sections the person may see (the menu hides the others, a hidden section is never opened)
  const authStatus = useAuthStatus();
  const shows = (item: Mode) => item === "access" ? isStandAdmin(authStatus) && authStatus?.mode !== "off" : canSee(authStatus, MODE_SECTION[item]);
  const [w, setW] = useState<Workspace | null>(null),
    [projectId, setProjectId] = useState(""),
    [reportLaunchId, setReportLaunchId] = useState<string | null>(null),
    [packs, setPacks] = useState<Row[]>([]),
    [packId, setPackId] = useState<string>(() => readStoredPack() ?? ""),
    [siteSettings, setSiteSettings] = useState<Row | null>(null),
    [mode, setMode] = useState<Mode>(() => (MODES.includes(parseRoute(window.location.hash).section as Mode) ? parseRoute(window.location.hash).section as Mode : "architecture")),
    [testId, setTestId] = useState<string | null>(() => ["tests", "prep"].includes(parseRoute(window.location.hash).section) ? parseRoute(window.location.hash).id : null),
    [sectionTab, setSectionTab] = useState<string | null>(() => parseRoute(window.location.hash).tab),
    [environments, setEnvironments] = useState<Row[]>([]),
    [environmentId, setEnvironmentId] = useState<string>(() => storedEnvironment()),
    [gitlabStatus, setGitlabStatus] = useState<Row | null>(null),
    [viewVersion, setViewVersion] = useState<Row | null>(null),
    [graphRows, setGraphRows] = useState<Row[]>([]),
    [edgeRows, setEdgeRows] = useState<Row[]>([]),
    [observables, setObservables] = useState<any[]>([]),
    [workflow, setWorkflow] = useState<Row | null>(null),
    [eventPrograms, setEventPrograms] = useState<EventProgram[]>([]),
    [selectedProgramId, setSelectedProgramId] = useState<string | null>(null),
    [, setQualificationDefinition] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null),
    [sideTab, setSideTab] = useState("element"),
    [detailTab, setDetailTab] = useState("parameters"),
    [run, setRun] = useState<Row | null>(null),
    [test, setTest] = useState<Row | null>(null),
    [validation, setValidation] = useState<Row | null>(null),
    [scenario] = useState(DEFAULT_SCENARIO_ID),
    [timeline] = useState<Row | null>(null),
    [, setFlow] = useState<ReactFlowInstance<Node, Edge> | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]),
    [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const modelNodes = useCallback(
    (rows: Row[], components: Row[]) =>
      rows.map((n) => {
        const c = components.find((x) => x.id === n.component_type_id);
        return {
          id: n.id,
          type: "lab",
          position: { x: n.x, y: n.y },
          data: {
            label: n.name,
            category: c?.category,
            level: c?.level,
            online: true,
            ports: c?.ports || [],
          },
        };
      }),
    [],
  );
  const modelEdges = (rows: Row[]) =>
    rows.map((e) => ({
      id: e.id,
      source: e.source_node_id,
      target: e.target_node_id,
      sourceHandle: e.source_port,
      targetHandle: e.target_port,
      label: e.flow_type,
      animated: e.enabled !== false,
      className: `domain-edge domain-${String(e.domain || e.flow_type).replaceAll(".", "-")}`,
      data: e,
    }));
  const workflowNodes = (rows: Row[]) =>
    rows.map((n) => ({
      id: n.id,
      type: "workflow",
      position: { x: n.x, y: n.y },
      data: {
        label: n.name,
        category: n.block_type,
        level: n.block_type,
        eventType: n.config?.event_type,
      },
    }));
  const workflowEdges = (rows: Row[]) =>
    rows.map((e) => ({
      id: e.id,
      source: e.source_node_id,
      target: e.target_node_id,
      label: e.condition_code || "True",
      type: "smoothstep",
      markerEnd: { type: MarkerType.ArrowClosed, color: "#d8e1dd" },
      className: "bpmn-sequence-flow",
    }));
  const refresh = useCallback(async () => {
    try {
      const next = await api.workspace(projectId || undefined);
      setW(next);
      api.packs().then(setPacks).catch(() => setPacks([]));
      setProjectId(next.project?.id || "");
      setViewVersion(next.version);
      setGraphRows(next.nodes);
      setEdgeRows(next.edges);
      setEventPrograms(next.event_programs || []);
      setSelectedProgramId((current) => current && (next.event_programs || []).some((item) => item.id === current) ? current : next.event_programs?.[0]?.id || null);
      setObservables(next.observables || []);
      setNodes(modelNodes(next.nodes, next.components));
      setEdges(modelEdges(next.edges));
      // 1.98.0: the system model (energy) was removed - a workspace may have no model version
      if (next.version) setQualificationDefinition((await api.qualificationDefinition(next.version.id)).item);
    } catch (e) {
      setError(String(e));
    }
  }, [setNodes, setEdges, modelNodes, projectId]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useEffect(() => {
    if (mode === "process") {
      if (workflow) {
        setNodes(workflowNodes(workflow.nodes));
        setEdges(workflowEdges(workflow.transitions));
      } else {
        setNodes([]);
        setEdges([]);
      }
    }
  }, [
    mode,
    workflow,
    w,
    graphRows,
    edgeRows,
    eventPrograms,
    selectedProgramId,
    setNodes,
    setEdges,
    modelNodes,
  ]);
  useEffect(() => {
    if (!run?.id || ["completed", "failed", "stopped"].includes(run.status))
      return;
    const id = setInterval(
      () =>
        api
          .getRun(run.id)
          .then(setRun)
          .catch(() => {}),
      650,
    );
    return () => clearInterval(id);
  }, [run?.id, run?.status]);
  const selected =
      mode === "process"
        ? workflow?.nodes?.find((n: Row) => n.id === selectedId)
        : graphRows.find((n) => n.id === selectedId),
    component = w?.components.find((c) => c.id === selected?.component_type_id),
    selectedEdge = mode === "process"
      ? workflow?.transitions?.find((edge: Row) => edge.id === selectedEdgeId)
      : edgeRows.find((edge) => edge.id === selectedEdgeId),
    immutable =
      mode === "process"
        ? workflow?.version?.status !== "draft"
        : true;
  const mutate = async (task: () => Promise<any>, refreshAfter = true) => {
    setBusy(true);
    setError("");
    setValidation(null);
    try {
      await task();
      if (refreshAfter) {
        if (mode === "process" && workflow)
          setWorkflow(await api.workflow(workflow.version.id));
        else await refresh();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const connect = (c: Connection) => {
    if (!c.source || !c.target || !w) return;
    if (mode === "process" && workflow)
      mutate(() =>
        api.addWorkflowTransition(workflow.version.id, {
          source_node_id: c.source,
          target_node_id: c.target,
          condition_code: "True",
        }),
      );
  };
  const drop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (immutable || !w) return;
    const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect(),
      position = {
        x: e.clientX - bounds.left - 90,
        y: e.clientY - bounds.top - 35,
      };
    try {
      if (mode === "process" && workflow) {
        const blockType = e.dataTransfer.getData("process");
        if (!blockType) return;
        await api.addWorkflowNode(workflow.version.id, {
          name: blockType.replaceAll("_", " "),
          block_type: blockType,
          x: position.x,
          y: position.y,
          config: {},
        });
      }
      await refresh();
      if (mode === "process" && workflow)
        setWorkflow(await api.workflow(workflow.version.id));
    } catch (err) {
      setError(String(err));
    }
  };
  useEffect(() => {
    const apply = () => {
      const route = parseRoute(window.location.hash);
      if (!MODES.includes(route.section as Mode)) return;
      setMode(route.section as Mode);
      setTestId(route.section === "tests" || route.section === "prep" ? route.id : null);
      setSectionTab(route.tab);
      // A link to a section (such as "Підготовка перед тестом" on a test tab) shows that section, keeping the tabs.
      setAppTabs((current) => current.active === MAIN_TAB ? current : { ...current, active: MAIN_TAB });
    };
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);
  useEffect(() => {
    const hash = routeHash(mode, mode === "tests" || mode === "prep" ? testId : null, mode === "tests" || mode === "results" ? sectionTab : null);
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
  }, [mode, testId, sectionTab]);
  const go = (next: Mode, options: { id?: string | null; tab?: string | null } = {}) => {
    setMode(next);
    setTestId(options.id ?? null);
    setSectionTab(options.tab ?? null);
  };
  useEffect(() => {
    // 1.101.0: a section the roles do not give (a link, a stored hash) - the first section that they give
    if (authStatus === undefined || shows(mode)) return;
    const first = MENU_ORDER.find(shows);
    if (first) go(first);
  }, [authStatus, mode]);  // eslint-disable-line react-hooks/exhaustive-deps
  // A test, a process or a replay opens in a tab of its own next to the section (env_ai_dev#8).
  const [appTabs, setAppTabs] = useState<{ tabs: AppTab[]; active: string }>(loadTabs);
  useEffect(() => saveTabs(appTabs.tabs, appTabs.active), [appTabs]);
  // A replay starts when its tab is first shown in this page (a stored tab replays again after a reload).
  const [replayNonces] = useState(() => new Map<string, number>());
  const openTab = (tab: AppTab) => setAppTabs((current) => ({
    tabs: current.tabs.some((item) => item.key === tab.key) ? current.tabs : [...current.tabs, tab],
    active: tab.key,
  }));
  // 1.29.0: a tab asked by a plugin - an agent session, or the settings of a new agent
  const openPluginTab = (tab: PluginTab) => openTab(tab.kind === "agent"
    ? { key: `agent:${tab.sessionId}`, kind: "agent", title: tab.title, sessionId: tab.sessionId }
    : { key: newAgentKey(tab.taskId), kind: "agent-new", title: newAgentTitle(tab.taskId), taskId: tab.taskId, taskTitle: tab.title });
  /** The tab of a new agent becomes the tab of its session in the same place (1.29.0). */
  const replaceTab = (key: string, tab: AppTab) => setAppTabs((current) => {
    const rest = current.tabs.filter((item) => item.key !== tab.key);
    const index = rest.findIndex((item) => item.key === key);
    return { tabs: index < 0 ? [...rest, tab] : rest.map((item, at) => at === index ? tab : item), active: tab.key };
  });
  const renameTab = (key: string, title: string) => setAppTabs((current) => ({
    ...current, tabs: current.tabs.map((item) => item.key === key ? { ...item, title } : item),
  }));
  const markTab = (key: string, mark: AgentMark) => setAppTabs((current) => ({
    ...current, tabs: current.tabs.map((item) => item.key === key && item.kind === "agent" ? { ...item, mark } : item),
  }));
  // 1.60.0: a section's tab shows the main page with its section where the person left it
  const showSectionTab = (tab: AppTab | undefined) => {
    if (tab?.kind === "section") go(tab.mode as Mode, { id: tab.id ?? null, tab: tab.tab ?? null });
  };
  const closeTab = (key: string) => {
    const index = appTabs.tabs.findIndex((item) => item.key === key);
    const tabs = appTabs.tabs.filter((item) => item.key !== key);
    if (!tabs.length) return;  // the last tab stays: there is always something to show
    const next = appTabs.active !== key ? appTabs.active : tabs[Math.min(index, tabs.length - 1)].key;
    setAppTabs({ tabs, active: next });
    if (appTabs.active === key) showSectionTab(tabs.find((item) => item.key === next));
  };
  // 1.75.0: a tab dragged onto another goes before or after it
  const moveTab = (key: string, target: string, after: boolean) => setAppTabs((current) => {
    const moved = current.tabs.find((item) => item.key === key);
    if (!moved || key === target) return current;
    const rest = current.tabs.filter((item) => item.key !== key);
    const index = rest.findIndex((item) => item.key === target);
    if (index < 0) return current;
    rest.splice(after ? index + 1 : index, 0, moved);
    return { ...current, tabs: rest };
  });
  const activateTab = (key: string) => {
    setAppTabs((current) => ({ ...current, active: key }));
    showSectionTab(appTabs.tabs.find((item) => item.key === key));
  };
  // 1.60.0: the main page always belongs to the tab of its section - opened once, then shown again (not repeated)
  useEffect(() => {
    setAppTabs((current) => {
      const key = sectionKey(mode);
      const shown = current.tabs.find((item) => item.key === current.active);
      if (current.active !== MAIN_TAB && shown && shown.kind !== "section") return current;
      if (current.active === key && shown) return current;
      const exists = current.tabs.some((item) => item.key === key);
      const sections = current.tabs.filter((item) => item.kind === "section").length;
      const tab: AppTab = { key, kind: "section", title: MODE_TITLE[mode], mode };
      const tabs = exists ? current.tabs : [...current.tabs.slice(0, sections), tab, ...current.tabs.slice(sections)];
      return { tabs, active: key };
    });
  }, [mode, appTabs.active]);
  // 1.60.0: the section's tab remembers the test and the inner tab it shows
  useEffect(() => {
    setAppTabs((current) => {
      const key = sectionKey(mode);
      const tab = current.tabs.find((item) => item.key === key);
      if (!tab || tab.kind !== "section" || (tab.id === testId && tab.tab === sectionTab)) return current;
      return { ...current, tabs: current.tabs.map((item) => item.key === key ? { ...tab, id: testId, tab: sectionTab } : item) };
    });
  }, [mode, testId, sectionTab]);
  const openTestTab = (id: string, title?: string) => {
    openTab({ key: `test:${id}`, kind: "test", title: title || id, testId: id });
    if (!title) api.test(id).then((item) => renameTab(`test:${id}`, item.title || id)).catch(() => {});
  };
  const openProcess = async (binding: string, replayRunId?: string) => {
    // A run to replay is recorded against one process version: open exactly that one, not whatever
    // process the binding points to now (a test may have moved to a shared process since, env_ai_dev#8).
    const recorded = replayRunId ? await api.e2eRun(replayRunId, 0).catch(() => null) : null;
    let targetId: string | undefined = recorded?.workflow_version_id || undefined;
    if (!targetId) {
      // A test either names its own process or follows a path through a shared one (`process` of the binding).
      const shared = (await api.testBindings().catch(() => [] as Row[])).find((item) => item.id === binding)?.process;
      targetId = processCatalog(w?.workflows || []).find((item) =>
        shared ? processIdOf(item.bpmn_xml) === shared : item.bpmn_xml?.includes(`aftertime:testBinding="${binding}"`))?.id;
    }
    if (!targetId) { setError(`Процес із прив'язкою «${binding}» не знайдено`); return; }
    if (replayRunId) {
      const when = recorded?.created_at ? new Date(recorded.created_at).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      openTab({ key: `replay:${replayRunId}`, kind: "replay", title: `Програвання: ${binding}${when ? ` · ${when}` : ""}`, versionId: targetId, runId: replayRunId });
    } else {
      const name = (w?.workflows || []).find((item: Row) => item.id === targetId)?.name;
      openTab({ key: `process:${targetId}`, kind: "process", title: name || binding, versionId: targetId });
    }
  };
  const replayNonce = (key: string) => {
    if (!replayNonces.has(key)) replayNonces.set(key, Date.now());
    return replayNonces.get(key) as number;
  };
  // a tab with a page of its own (a test, a process, an agent); a section's tab shows the main page
  // 1.101.0: tabs of sections the roles do not give are not shown (stored tabs of another person, the test connection)
  const tabShown = (tab: AppTab) => tab.kind === "section" ? (MODES.includes(tab.mode as Mode) ? shows(tab.mode as Mode) : true)
    : tab.kind === "agent" || tab.kind === "agent-new" ? shows("dev") : shows("tests");
  const shownTabs = appTabs.tabs.filter(tabShown);
  const activeTab = shownTabs.find((item) => item.key === appTabs.active && item.kind !== "section") || null;
  const testing = mode === "tests" || mode === "results" || mode === "prep" || mode === "api" || mode === "contours" || mode === "pipelines";
  // 1.9.0: the section «Розробка» (plugins) is a full page too, without the model and contour controls
  const devMode = mode === "dev" || mode === "edt" || mode === "itsm";   // 1.105.0: «ITSM» - a plugin page like «EDT»
  const accessMode = mode === "access";
  const fullPage = mode === "architecture" || testing || devMode || accessMode;  // 1.98.0: «Архітектура» is a page of its own
  const currentPack = selectablePacks(packs).find((pack) => pack.id === packId);
  const processOnly = !!currentPack && !hasSystemModel(currentPack);
  useEffect(() => {
    // Without a choice made in this tab, open the contour named in the settings.
    api.settings().then((settings) => {
      setSiteSettings(settings);
      if (readStoredPack() === null && settings.default_pack) setPackId(settings.default_pack);
    }).catch(() => setSiteSettings({}));
  }, []);
  useEffect(() => {
    // A contour of processes opens straight on its default process.
    if (!processOnly || mode !== "process" || workflow || !w) return;
    const workflowId = defaultProcess(currentPack, siteSettings?.default_process || "");
    const version = processCatalog(w.workflows).find((item) => item.workflow_id === workflowId);
    if (version) api.workflow(version.id).then(setWorkflow).catch((error) => setError(String(error)));
  }, [processOnly, mode, workflow, w, currentPack, siteSettings]);
  const loadEnvironments = useCallback(() => {
    api.environments().then((rows) => {
      setEnvironments(rows);
      setEnvironmentId((current) => (rows.some((row) => row.id === current) ? current : rows[0]?.id || ""));
    }).catch(() => setEnvironments([]));
  }, []);
  useEffect(() => { loadEnvironments(); }, [loadEnvironments]);
  useEffect(() => {
    // the state of GitLab is seen in every testing view: when it is down, pipelines run locally
    const load = () => api.gitlabStatus().then(setGitlabStatus).catch(() => setGitlabStatus(null));
    load();
    const timer = window.setInterval(load, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!w)
    return <div className="loading">MODEL LAB · завантаження… {error}</div>;
  return (
    <main className={`app-shell ${testing || processOnly || devMode || accessMode ? "reports-shell" : ""} with-app-tabs ${activeTab ? "on-tab-page" : ""}`}>
      <UpdateNotice />
      <header className="topbar">
        <div className="brand">
          <i />
          <span>
            <b>AFTERTIME<em className="brand-version" title={`Версія Aftertime ${__APP_VERSION__}`}>v{__APP_VERSION__}</em></b>
            <small>MODEL LAB · SCRIPTED RUNTIME</small>
          </span>
        </div>
        <div className="title">
          <small>{activeTab ? "ВКЛАДКА" : accessMode ? "РОЛІ · ЗАПРОШЕННЯ · КОРИСТУВАЧІ" : mode === "edt" ? "КОНФІГУРАЦІЯ 1С" : mode === "itsm" ? "СТАТУСИ SKI · ТІКЕТИ GLPI" : devMode ? "ІНТЕРФЕЙС РОЗРОБНИКА" : testing ? "НАСКРІЗНЕ ТЕСТУВАННЯ" : mode === "architecture" ? "ВИМОГИ · ФУНКЦІЇ · ПРОЦЕСИ" : "ПРОЦЕС BPMN 2.0"}</small>
          <b>
            {activeTab ? activeTab.title : accessMode ? "Доступ" : mode === "edt" ? "EDT" : mode === "itsm" ? "ITSM" : devMode ? "Розробка" : mode === "tests" ? "Тести" : mode === "results" ? "Результати" : mode === "prep" ? "Підготовка стенда" : mode === "api" ? "API-тести" : mode === "contours" ? "Контури" : mode === "pipelines" ? "Пайплайни CI/CD" : mode === "process"
              ? workflow?.version?.name || "Процес"
              : "Архітектура"}
          </b>
        </div>
        <div className="model-tools">
          {testing && <GitlabBadge status={gitlabStatus} compact />}
          {testing && <select aria-label="Контур" className="env-picker" title="Контур: його точки входу перевіряють API-тести; опис - у розділі «Контури»"
            value={environmentId} onChange={(event) => { setEnvironmentId(event.target.value); storeEnvironment(event.target.value); }}>
            {!environments.length && <option value="">Контурів немає</option>}
            {environments.map((item) => <option value={item.id} key={item.id}>Контур: {item.title}</option>)}
          </select>}
          {(shows("tests") || shows("architecture")) && <select aria-label="Пакет моделі" className="pack-picker" value={currentPack?.id || ""} onChange={(event) => {
            const next = packs.find((pack) => pack.id === event.target.value);
            setPackId(event.target.value);
            storePack(event.target.value);
            setWorkflow(null);
            void next;
          }}>
            <option value="">Усі пакети</option>
            {selectablePacks(packs).map((pack) => <option value={pack.id} key={pack.id}>{pack.title}</option>)}
          </select>}
        </div>
        <div className="mode-switch" onClickCapture={() => activateTab(MAIN_TAB)}>
          {/* 1.98.0: «Архітектура» instead of «BPMN 2.0»; «Модель», «Події», «Учасники та процеси» were removed with the energy system */}
          {shows("architecture") && <button
            className={mode === "architecture" || mode === "process" ? "active" : ""}
            onClick={() => {
              setMode("architecture");
              setSelectedId(null);
            }}
          >
            Архітектура
          </button>}
          {shows("tests") && <button
            className={mode === "tests" ? "active" : ""}
            onClick={() => go("tests")}
          >
            Тести
          </button>}
          {shows("results") && <button
            className={mode === "results" ? "active" : ""}
            onClick={() => {
              setReportLaunchId(null);
              go("results");
            }}
          >
            Результати
          </button>}
          {shows("api") && <button
            className={mode === "api" ? "active" : ""}
            title="API-тести за шаблонами на обраному контурі, без відео"
            onClick={() => go("api")}
          >
            API-тести
          </button>}
          {shows("contours") && <button
            className={mode === "contours" ? "active" : ""}
            title="Контури: модель C4, вузли й адреси, точки входу http/https, секрети"
            onClick={() => go("contours")}
          >
            Контури
          </button>}
          {shows("pipelines") && <button
            className={mode === "pipelines" ? "active" : ""}
            title="Пайплайни CI/CD: схема, події, локальний запуск без GitLab, прогони GitLab"
            onClick={() => go("pipelines")}
          >
            Пайплайни
          </button>}
          {shows("prep") && <button
            className={mode === "prep" ? "active" : ""}
            title="Що стенд робить перед тестами: кроки, їх порядок і файли"
            onClick={() => go("prep", { id: testId })}
          >
            Підготовка
          </button>}
          {shows("dev") && <button
            className={mode === "dev" ? "active" : ""}
            title="Інтерфейс розробника: задачі Bitrix24 за типами, час за днями, плагіни"
            onClick={() => go("dev")}
          >
            Розробка
          </button>}
          {shows("edt") && <button
            className={mode === "edt" ? "active" : ""}
            title="EDT (веб): навігатор конфігурації, редактор BSL і форм, помилки, зміни git, оновлення бази"
            onClick={() => go("edt")}
          >
            EDT
          </button>}
          {shows("itsm") && <button
            className={mode === "itsm" ? "active" : ""}
            title="ITSM (GLPI): прийом статусів SKI, показники, відкриті тікети"
            onClick={() => go("itsm")}
          >
            ITSM
          </button>}
        </div>
        {/* 1.62.1: an empty status and version («— v—») are not shown */}
        <div className="version" hidden={testing || devMode || mode !== "process" || !workflow?.version?.version}>
          <span className={workflow?.version?.status}>{workflow?.version?.status || "—"}</span>
          <b>v{workflow?.version?.version || "—"}</b>
        </div>
        {/* 1.62.1: the user's menu - in the top right corner */}
        <UserMenu />
      </header>
      {/* 1.101.0: the test connection of an administrator - Aftertime with the roles of an invitation, read only */}
      {authStatus?.user?.preview && <div className="preview-banner" role="status">
        Тестове підключення: ви бачите Aftertime так, як побачить запрошений ({authStatus.user.preview.note || "без примітки"}); лише перегляд.
        <button onClick={endPreview}>Завершити тестове підключення</button>
      </div>}
      {error && (
        <div className="error">
          {error}
          <button onClick={() => setError("")}>×</button>
        </div>
      )}
      {/* The bar stays even with the section alone: the tabs never vanish from under the person (env_ai_dev#24). */}
      <AppTabsBar tabs={shownTabs} active={appTabs.active} onActivate={activateTab} onClose={closeTab} onMove={moveTab} />
      {shownTabs.map((tab) => tab.kind === "section" ? null : <section key={tab.key} className="app-tab-page" hidden={tab.key !== appTabs.active} role="tabpanel" aria-label={tab.title}>
        <ErrorBoundary key={tab.key}>{tab.kind === "agent"
          ? <AgentSessionTab sessionId={tab.sessionId} onError={setError} onTitle={(title) => renameTab(tab.key, title)} onMark={(mark) => markTab(tab.key, mark)}
              onOpenTab={openPluginTab} />
          : tab.kind === "agent-new"
          ? <NewAgentTab taskId={tab.taskId} taskTitle={tab.taskTitle} onError={setError} onCancel={() => closeTab(tab.key)}
              onCreated={(session) => replaceTab(tab.key, { key: `agent:${session.id}`, kind: "agent", sessionId: String(session.id),
                title: session.task_id ? `#${session.task_id} ${session.title || ""}`.trim() : session.title || "Агент" })} />
          : tab.kind === "test"
          ? <TestsView single selectedId={tab.testId} tab={null} onSelect={() => {}} onTab={() => {}} onOpenProcess={openProcess}
              onOpenLaunch={(launchId) => { setReportLaunchId(launchId); activateTab(MAIN_TAB); go("results", { tab: "reports" }); }}
              onError={setError} onCloseSingle={() => closeTab(tab.key)} />
          : <ProcessTabPage versionId={tab.versionId} shown={tab.key === appTabs.active} onError={setError}
              replay={tab.kind === "replay" ? { runId: tab.runId, nonce: replayNonce(tab.key) } : null}
              onOpenReport={(launchId) => { setReportLaunchId(launchId); activateTab(MAIN_TAB); go("results", { tab: "reports" }); }}
              onOpenInSection={(item) => { setWorkflow(item); setValidation(null); activateTab(MAIN_TAB); go("process"); }} />}
        </ErrorBoundary>
      </section>)}
      <div className="main-tab-page" hidden={!!activeTab}>
      <section className={`workbench ${fullPage ? "participant-workbench" : ""} ${processOnly && mode === "process" ? "process-only" : ""}`}>
        {mode === "dev" ? <ErrorBoundary key="dev"><DevSection onError={setError} onOpenTab={openPluginTab} /></ErrorBoundary>
        : mode === "access" ? <ErrorBoundary key="access"><AccessView onError={setError} /></ErrorBoundary>
        : mode === "edt" ? <ErrorBoundary key="edt"><PluginPage pluginId="edt" viewId="workbench" onError={setError} onOpenTab={openPluginTab} /></ErrorBoundary>
        : mode === "itsm" ? <ErrorBoundary key="itsm"><PluginPage pluginId="itsm" viewId="itsm" onError={setError} onOpenTab={openPluginTab} /></ErrorBoundary>
        : mode === "api" ? <ErrorBoundary key="api"><ApiTestsView environment={environmentId} onOpenTest={openTestTab} onError={setError} /></ErrorBoundary>
        : mode === "pipelines" ? <ErrorBoundary key="pipelines"><PipelinesView onError={setError} /></ErrorBoundary>
        : mode === "contours" ? <ErrorBoundary key="contours"><EnvironmentsView environment={environmentId}
          onEnvironment={(id) => { setEnvironmentId(id); storeEnvironment(id); }} onChanged={loadEnvironments} onError={setError} /></ErrorBoundary>
        : mode === "prep" ? <ErrorBoundary key="prep"><StandPrepView
          caseId={testId}
          onCase={(id) => setTestId(id)}
          onError={setError}
        /></ErrorBoundary> : mode === "tests" ? <ErrorBoundary key="tests"><TestsView
          selectedId={testId}
          tab={sectionTab}
          onSelect={(id) => setTestId(id)}
          onTab={(tab) => setSectionTab(tab)}
          onOpenProcess={openProcess}
          onOpenLaunch={(launchId) => { setReportLaunchId(launchId); go("results", { tab: "reports" }); }}
          onError={setError}
          onOpenTest={openTestTab}
        /></ErrorBoundary> : mode === "results" ? <ErrorBoundary key="results"><ResultsView
          tab={sectionTab}
          onTab={(tab) => setSectionTab(tab)}
          onOpenTest={(id) => openTestTab(id)}
          reportLaunchId={reportLaunchId}
          onOpenProcess={openProcess}
          onError={setError}
        /></ErrorBoundary> : mode === "architecture" ? <ErrorBoundary key="architecture"><PluginPage pluginId="architecture" viewId="architecture"
          onError={setError} onOpenTab={openPluginTab} /></ErrorBoundary> : <>
        {<Palette mode={mode} w={w} disabled={immutable} />}
        <section
          className={`canvas ${mode === "process" ? "bpmn-canvas" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={drop}
        >
          <div className="toolbar">
            {(
              <>
                {immutable && workflow && (
                  <button
                    onClick={async () => {
                      const draft = await api.cloneWorkflow(
                        workflow.version.id,
                      );
                      setWorkflow(draft);
                      setValidation(null);
                    }}
                  >
                    Створити draft-копію
                  </button>
                )}
                <button
                  disabled={immutable || !workflow}
                  onClick={async () =>
                    workflow &&
                    setValidation(
                      await api.validateWorkflow(workflow.version.id),
                    )
                  }
                >
                  ✓ Перевірити workflow
                </button>
                <button
                  disabled={immutable || !workflow || !validation?.valid}
                  onClick={async () => {
                    if (!workflow) return;
                    await api.publishWorkflow(workflow.version.id);
                    setWorkflow(await api.workflow(workflow.version.id));
                  }}
                >
                  Опублікувати workflow
                </button>
              </>
            )}
            {mode === "process" && w && (
              <select
                className="process-picker"
                value={workflow?.version?.id || ""}
                onChange={async (event) => {
                  if (!event.target.value) return;
                  setWorkflow(await api.workflow(event.target.value));
                  setValidation(null);
                }}
              >
                <option value="">Оберіть процес…</option>
                {processCatalog(inPack(w.workflows, currentPack, "workflows", (row: Row) => row.workflow_id)).map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.tested ? "✓ E2E · " : ""}{item.name} · v{item.version}
                  </option>
                ))}
              </select>
            )}
            <span>{"BPMN 2.0 · "}{immutable ? "Immutable snapshot · " : "Draft · "}{`${nodes.length} вузлів · ${edges.length} зв’язків`}</span>
          </div>
          {mode === "process" && workflow ? <BpmnEditor
            workflow={workflow}
            immutable={immutable}
            onSaved={setWorkflow}
            onValidation={setValidation}
            onError={setError}
            onOpenReport={(launchId) => {
              setReportLaunchId(launchId);
              go("results", { tab: "reports" });
            }}
          /> : <ReactFlow
            onInit={setFlow}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            nodesDraggable={!immutable}
            nodesConnectable={!immutable}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={connect}
            isValidConnection={undefined}
            onNodeClick={(_, n) => {
              setSelectedId(n.id);
              setSelectedEdgeId(null);
              setSideTab("element");
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdgeId(edge.id);
              setSelectedId(null);
              setSideTab("element");
            }}
            onNodeDragStop={(_, n) => {
              if (immutable) return;
              api.updateWorkflowNode(n.id, {
                  x: n.position.x,
                  y: n.position.y,
                });
            }}
            fitView
          >
            <Background gap={20} color="#17332b" />
            <MiniMap
              pannable
              zoomable
              nodeColor={(n) => palette[(n.data as any).category]}
            />
            <Controls />
          </ReactFlow>}
        </section>
        {<RightPanel
          run={run}
          timeline={timeline}
          selected={selected}
          selectedEdge={selectedEdge}
          component={component}
          w={{ ...w, observables }}
          viewVersion={viewVersion}
          scenario={scenario}
          workflow={workflow}
          sideTab={sideTab}
          setSideTab={setSideTab}
          detailTab={detailTab}
          setDetailTab={setDetailTab}
          immutable={immutable}
          test={test}
          setTest={setTest}
          mutate={mutate}
          mode={mode}
        />}
        </>}
      </section>
      </div>
      {busy && <div className="busy">ОБРОБКА…</div>}
    </main>
  );
}

function Palette({
  mode,
  w,
  disabled,
}: {
  mode: string;
  w: Workspace;
  disabled: boolean;
}) {
  const blocks = [
    "Start",
    "Event Trigger",
    "Timer",
    "Condition",
    "Python Action",
    "Wait",
    "Resource Operation",
    "Component Command",
    "Metric Check",
    "Manual Command",
    "Parallel Split",
    "Join",
    "Success",
    "Failure",
  ];
  return (
    <aside className="palette">
      <PaneTitle
        small={mode === "model" ? "БАЗА ЕЛЕМЕНТІВ" : "БЛОКИ ПРОЦЕСУ"}
        title={mode === "model" ? "Компоненти" : "Workflow"}
      />
      <input placeholder="Пошук…" />
      <div className="palette-list">
        {(mode === "model"
          ? w.components
          : blocks.map((x) => ({
              id: x.toLowerCase().replaceAll(" ", "_"),
              name: x,
              category: x.toLowerCase().replaceAll(" ", "_"),
            }))
        ).map((c: any) => (
          <button
            disabled={disabled}
            draggable={!disabled}
            onDragStart={(e) => e.dataTransfer.setData(mode, c.id)}
            key={c.id}
          >
            <i style={{ background: palette[c.category] || "#64d8cb" }} />
            <span>
              <b>{c.name}</b>
              <small>
                {mode === "model"
                  ? `${c.level} · ${c.category}`
                  : "scriptable block"}
              </small>
            </span>
            <em>⠿</em>
          </button>
        ))}
      </div>
      <p>
        {disabled
          ? "Published snapshot доступний для запуску й діагностики."
          : "Перетягніть блок на полотно та з’єднайте переходи."}
      </p>
    </aside>
  );
}

function RightPanel({
  run,
  timeline,
  selected,
  selectedEdge,
  component,
  w,
  viewVersion,
  scenario,
  workflow,
  sideTab,
  setSideTab,
  detailTab,
  setDetailTab,
  immutable,
  test,
  setTest,
  mutate,
  mode,
}: any) {
  const tabs = [
      "element",
      "events",
      "process",
      "repair",
      "resources",
      "control",
      "diagnostics",
    ],
    labels: any = {
      element: "Елемент",
      events: "Події",
      process: "Опис процесу",
      repair: "Ремонт",
      resources: "Ресурси",
      control: "Керування",
      diagnostics: "Діагностика",
    };
  return (
    <aside className="inspector">
      <div className="side-tabs">
        {tabs.map((x) => (
          <button
            className={sideTab === x ? "active" : ""}
            onClick={() => setSideTab(x)}
            key={x}
          >
            {labels[x]}
          </button>
        ))}
      </div>
      {sideTab === "element" && (
        <>
          <PaneTitle
            small="ІНСПЕКТОР"
            title={selected?.name || selectedEdge?.connection_key || "Оберіть вузол або зв’язок"}
          />
          {selectedEdge && mode === "process" && <div className="workflow-element-form"><small>SEQUENCE FLOW</small><b>{selectedEdge.condition_code || "True"}</b>{!immutable && <button className="danger-action" onClick={() => mutate(() => api.deleteWorkflowTransition(selectedEdge.id))}>Видалити перехід</button>}</div>}
          {selectedEdge && mode !== "process" && <ConnectionInspector edge={selectedEdge} immutable={immutable} mutate={mutate} w={w} version={viewVersion} />}
          {selected && (
            <>
              <div className="tabs">
                {["parameters", "ports", "monitoring", "state", "python", "test"].map((x) => (
                  <button
                    className={detailTab === x ? "active" : ""}
                    onClick={() => setDetailTab(x)}
                    key={x}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {detailTab === "parameters" && (
                selected.component_type_id ? <ParameterForm readOnly={immutable} schema={component?.parameters_schema || {}} value={selected.parameters || {}} save={(parameters) => mutate(() => api.updateNode(selected.id, { parameters }))} /> : <WorkflowElementForm node={selected} readOnly={immutable} save={(value) => mutate(() => api.updateWorkflowNode(selected.id, value))} />
              )}{" "}
              {detailTab === "ports" && <PortInspector component={component} overrides={selected.port_overrides} />}{" "}
              {detailTab === "monitoring" && <MonitorPicker w={w} version={viewVersion} target={selected} immutable={immutable} mutate={mutate} />}{" "}
              {detailTab === "state" && (
                <JsonEditor
                  readOnly={immutable}
                  label="Початковий стан"
                  value={selected.initial_state || {}}
                  save={(v: any) =>
                    mutate(() =>
                      api.updateNode(selected.id, { initial_state: v }),
                    )
                  }
                />
              )}{" "}
              {detailTab === "python" && (
                <CodeEditor
                  readOnly={immutable}
                  value={selected.python_code || component?.python_code || ""}
                  save={(v: string) =>
                    mutate(() =>
                      selected.component_type_id
                        ? api.updateNode(selected.id, { python_code: v })
                        : api.updateWorkflowNode(selected.id, {
                            python_code: v,
                          }),
                    )
                  }
                />
              )}{" "}
              {detailTab === "test" && (
                <div className="test">
                  <button
                    onClick={async () =>
                      component &&
                      setTest(
                        await api.testComponent(component.id, {
                          python_code: selected.python_code,
                          parameters: selected.parameters,
                          state: selected.initial_state,
                          action: "tick",
                          dt: component.tick_seconds,
                        }),
                      )
                    }
                  >
                    ▶ Один крок
                  </button>
                  {test && <pre>{JSON.stringify(test, null, 2)}</pre>}
                </div>
              )}
              {!immutable && selected.component_type_id && <button className="danger-action" onClick={() => mutate(() => api.deleteNode(selected.id))}>Видалити елемент</button>}
              {!immutable && mode === "process" && !selected.component_type_id && selected.block_type !== "start" && <button className="danger-action workflow-delete" onClick={() => mutate(() => api.deleteWorkflowNode(selected.id))}>Видалити BPMN-елемент</button>}
            </>
          )}
        </>
      )}
      {sideTab === "events" && (
        <><EventComposer w={w} scenario={scenario} run={run} target={selected || selectedEdge} targetKind={selectedEdge ? "connection" : "component"} mutate={mutate} /><CepBuilder w={w} scenario={scenario} mutate={mutate} /><EventList events={run?.events || []} timeline={timeline} /></>
      )}{" "}
      {sideTab === "process" && <ProcessState workflow={workflow} run={run} immutable={immutable} mutate={mutate} />}{" "}
      {sideTab === "repair" && <WorkOrders rows={run?.work_orders || []} />}{" "}
      {sideTab === "resources" && (
        <Resources
          state={run?.state?.resources}
          transactions={run?.resource_transactions}
        />
      )}{" "}
      {sideTab === "control" && <Commands workflow={workflow} run={run} />}{" "}
      {sideTab === "diagnostics" && (
        <pre>
          {JSON.stringify(
            {
              run: run?.status,
              summary: run?.summary,
              selected: selected && run?.state?.nodes?.[selected.id],
            },
            null,
            2,
          )}
        </pre>
      )}
    </aside>
  );
}

function PortInspector({ component, overrides }: { component: Row; overrides?: Row }) {
  const ports: PortContract[] = component?.ports || [];
  return <div className="contract-list">
    <small>КОНТРАКТ ПОРТІВ · v{component?.version || 1}</small>
    {ports.map((port) => <div className={`contract-port domain-${port.domain.replaceAll(".", "-")}`} key={port.key}>
      <i>{port.direction === "input" ? "→" : port.direction === "output" ? "←" : "↔"}</i>
      <span><b>{overrides?.[port.key]?.name || port.name}</b><small>{port.domain} · {port.quantity}{port.unit ? ` · ${port.unit}` : ""}</small></span>
      {port.required && <em>обов’язковий</em>}
    </div>)}
  </div>;
}

function ConnectionInspector({ edge, immutable, mutate, w, version }: any) {
  return <div className="connection-inspector">
    <div className="connection-route"><b>{edge.source_port}</b><i>→</i><b>{edge.target_port}</b></div>
    <dl><dt>Середовище</dt><dd>{edge.domain || edge.flow_type}</dd><dt>Стан</dt><dd>{edge.enabled === false ? "вимкнено" : "активний"}</dd></dl>
    <JsonEditor readOnly={immutable} label="Властивості зв’язку" value={edge.parameters || {}} save={(parameters) => mutate(() => api.updateEdge(edge.id, { parameters }))} />
    <MonitorPicker w={w} version={version} target={edge} immutable={immutable} mutate={mutate} />
    {!immutable && <div className="connection-actions"><button onClick={() => mutate(() => api.updateEdge(edge.id, { enabled: edge.enabled === false }))}>{edge.enabled === false ? "Увімкнути" : "Вимкнути"}</button><button className="danger-action" onClick={() => mutate(() => api.deleteEdge(edge.id))}>Видалити зв’язок</button></div>}
  </div>;
}

function MonitorPicker({ w, version, target, immutable, mutate }: { w: Workspace; version: Row; target: Row; immutable: boolean; mutate: any }) {
  const available = (w.observables || []).filter((item) => item.target_id === target.id),
    [selected, setSelected] = useState("");
  useEffect(() => setSelected(available[0]?.address || ""), [target.id]);
  const add = () => {
    const observable = available.find((item) => item.address === selected);
    if (!observable) return;
    const current = (w.monitors || []).find((item) => item.model_version_id === version.id);
    const series = { address: observable.address, name: observable.name, unit: observable.unit, style: "line", color: seriesColors[(current?.panels?.[0]?.series?.length || 0) % seriesColors.length] };
    if (!current) return mutate(() => api.createMonitor(version.id, { name: "Монітор моделі", panels: [{ id: "main", name: "Основні показники", type: "chart", series: [series] }] }));
    const panels = current.panels?.length ? current.panels.map((panel: Row, index: number) => index ? panel : { ...panel, series: [...(panel.series || []).filter((item: Row) => item.address !== series.address), series] }) : [{ id: "main", name: "Основні показники", type: "chart", series: [series] }];
    return mutate(() => api.updateMonitor(current.id, { panels }));
  };
  return <div className="monitor-picker">
    <small>ДОСТУПНІ ПОКАЗНИКИ · визначені моделлю</small>
    {!available.length ? <p>Цей елемент поки не публікує показників.</p> : <>
      <select value={selected} onChange={(event) => setSelected(event.target.value)}>{available.map((item) => <option value={item.address} key={item.address}>{item.name}{item.unit ? ` · ${item.unit}` : ""}</option>)}</select>
      <button disabled={immutable} onClick={add}>＋ Додати до моніторингу</button>
      {immutable && <p>Створіть draft-копію моделі, щоб змінити шаблон моніторингу.</p>}
    </>}
  </div>;
}

function EventComposer({ w, scenario, run, target, targetKind, mutate }: any) {
  const definitions = (w.event_types || []).filter((item: Row) => !target || !item.target_kinds?.length || item.target_kinds.includes(targetKind)),
    [eventType, setEventType] = useState("");
  useEffect(() => setEventType(definitions[0]?.id || ""), [target?.id, targetKind, w.event_types?.length]);
  if (!target) return <div className="event-composer"><small>НОВА ПОДІЯ</small><p>Оберіть елемент або зв’язок на схемі, щоб створити подію з правильною ціллю.</p></div>;
  const submit = () => {
    if (!eventType) return;
    const body = { event_type: eventType, target: { kind: targetKind, id: target.id, key: target.instance_key || target.connection_key || target.id }, payload: {}, title: definitions.find((item: Row) => item.id === eventType)?.name || eventType };
    return mutate(() => run?.id ? api.inject(run.id, body) : api.createScenarioEvent(scenario, { ...body, offset_seconds: 0 }));
  };
  return <div className="event-composer"><small>НОВА ТИПІЗОВАНА ПОДІЯ</small><b>{target.name || target.connection_key}</b><select value={eventType} onChange={(event) => setEventType(event.target.value)}>{definitions.map((item: Row) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button disabled={!eventType} onClick={submit}>{run?.id ? "Додати до run" : "Додати до сценарію"}</button></div>;
}

function CepBuilder({ w, scenario, mutate }: any) {
  const numeric = (w.observables || []).filter((item: Row) => item.value_type === "number"),
    [operator, setOperator] = useState("compare"), [observable, setObservable] = useState(numeric[0]?.address || "system:frequency_hz"),
    [comparison, setComparison] = useState("lt"), [value, setValue] = useState(49.5), [windowSeconds, setWindowSeconds] = useState(30),
    [eventTypes, setEventTypes] = useState("line_fault, trip"), [emit, setEmit] = useState((w.event_types || [])[0]?.id || "alert");
  const save = () => {
    const metric = { operator: "compare", observable, comparison, value, hysteresis: 0.02 }, event = { operator: "event", event_type: eventTypes.split(",")[0].trim(), window_seconds: windowSeconds };
    let condition: Row = metric;
    if (["average", "min", "max", "trend"].includes(operator)) condition = { operator, observable, comparison, value, window_seconds: windowSeconds };
    else if (operator === "duration") condition = { operator, seconds: windowSeconds, condition: metric };
    else if (operator === "absence") condition = { operator, window_seconds: windowSeconds, condition: event };
    else if (operator === "sequence") condition = { operator, event_types: eventTypes.split(",").map((item) => item.trim()).filter(Boolean), window_seconds: windowSeconds };
    else if (operator === "count") condition = { operator, condition: event, comparison, value, window_seconds: windowSeconds };
    else if (["all", "any"].includes(operator)) condition = { operator, conditions: [metric, event] };
    else if (operator === "not") condition = { operator, condition: metric };
    return mutate(() => api.createCepRule(scenario, { name: `${operator} → ${emit}`, condition, emit: { event_type: emit, payload: {} } }));
  };
  return <details className="cep-builder"><summary>＋ Правило автоматичного виявлення (CEP)</summary><div><label>Умова<select value={operator} onChange={(event) => setOperator(event.target.value)}>{["compare", "all", "any", "not", "sequence", "count", "average", "min", "max", "duration", "absence", "trend"].map((item) => <option key={item}>{item}</option>)}</select></label>{!["sequence", "absence"].includes(operator) && <label>Показник<select value={observable} onChange={(event) => setObservable(event.target.value)}>{numeric.map((item: Row) => <option value={item.address} key={item.address}>{item.target_name} · {item.name}</option>)}</select></label>}<label>Порівняння<select value={comparison} onChange={(event) => setComparison(event.target.value)}>{["lt", "lte", "gt", "gte", "eq", "ne"].map((item) => <option key={item}>{item}</option>)}</select></label><label>Значення<input type="number" value={value} onChange={(event) => setValue(Number(event.target.value))} /></label><label>Вікно / тривалість, с<input type="number" value={windowSeconds} onChange={(event) => setWindowSeconds(Number(event.target.value))} /></label><label>Послідовність подій<input value={eventTypes} onChange={(event) => setEventTypes(event.target.value)} /></label><label>Створити подію<select value={emit} onChange={(event) => setEmit(event.target.value)}>{(w.event_types || []).map((item: Row) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><button onClick={save}>Зберегти правило</button></div></details>;
}

function EventList({
  events,
  timeline,
}: {
  events: Row[];
  timeline: Row | null;
}) {
  const [view, setView] = useState<"programmed" | "monitor">("monitor"),
    timelineStart = timeline?.start || new Date().toISOString();
  const templates: Row[] = (timeline?.events || []).map((e: Row) => ({
    ...e,
    scheduled_at: new Date(
      new Date(timelineStart).getTime() + e.offset_seconds * 1000,
    ).toISOString(),
    status: "programmed",
    payload: {
      ...e.payload,
      _phase: e.phase,
      _title: e.title,
      _evidence: e.evidence_kind,
    },
  }));
  const programmed: Row[] = events.length ? events : templates,
    processed: Row[] = events
      .filter((e: Row) => e.status === "processed")
      .sort(
        (a: Row, b: Row) =>
          new Date(b.scheduled_at).getTime() -
          new Date(a.scheduled_at).getTime(),
      ),
    rows: Row[] = view === "monitor" ? processed : programmed;
  return (
    <div className="side-list">
      <PaneTitle
        small={view === "monitor" ? "ФАКТИЧНИЙ ЖУРНАЛ" : "КАЛЕНДАР"}
        title={
          view === "monitor"
            ? `Монітор · ${processed.length}`
            : `Запрограмовано · ${programmed.length}`
        }
      />
      <div className="event-mode">
        <button
          className={view === "programmed" ? "active" : ""}
          onClick={() => setView("programmed")}
        >
          Запрограмовані
        </button>
        <button
          className={view === "monitor" ? "active" : ""}
          onClick={() => setView("monitor")}
        >
          Монітор подій
        </button>
      </div>
      {!rows.length && (
        <p>
          {view === "monitor"
            ? "Виконані події з’являтимуться тут, найновіші — зверху."
            : "Події не запрограмовані."}
        </p>
      )}
      {rows.map((e: Row) => (
        <article key={e.id}>
          <time>{clock(e.scheduled_at)}</time>
          <b>{e.payload?._title || e.event_type}</b>
          <span>
            {e.payload?._phase || e.origin} ·{" "}
            {e.payload?._evidence || "derived"}
          </span>
          <em className={e.status}>{e.status}</em>
        </article>
      ))}
    </div>
  );
}
function ProcessState({
  workflow,
  run,
  immutable,
  mutate,
}: {
  workflow: Row | null;
  run: Row | null;
  immutable: boolean;
  mutate: (action: () => Promise<any>) => Promise<any>;
}) {
  const [description, setDescription] = useState("");
  useEffect(() => setDescription(workflow?.version?.description || ""), [workflow?.version?.id, workflow?.version?.description]);
  return (
    <div className="side-list">
      <PaneTitle
        small="WORKFLOW"
        title={workflow?.version?.name || "Не підключено"}
      />
      {workflow?.version && <div className="workflow-description-form">
        <small>ОПИС ПРОЦЕСУ · УКРАЇНСЬКОЮ</small>
        <textarea
          aria-label="Опис процесу українською мовою"
          value={description}
          readOnly={immutable}
          placeholder="Опишіть українською призначення, умову запуску, область дії та послідовність цього BPMN-процесу."
          onChange={(event) => setDescription(event.target.value)}
        />
        <span>{immutable ? "Опублікована версія · створіть чернетку для редагування" : "Цей текст належить поточній версії BPMN-схеми."}</span>
        {!immutable && <button disabled={description === (workflow.version.description || "")} onClick={() => mutate(() => api.updateWorkflow(workflow.version.id, { description }))}>Зберегти опис</button>}
      </div>}
      {workflow?.nodes?.map((n: Row) => (
        <article
          key={n.id}
          className={
            run?.workflow_instances?.[0]?.current_node_id === n.id
              ? "current"
              : ""
          }
        >
          <b>{n.name}</b>
          <span>
            {n.block_type} · {n.config?.event_type}
          </span>
        </article>
      ))}
      {run?.active_workflow_tasks?.map((task: Row) => (
        <article key={task.id} className="current">
          <small>РУЧНЕ ЗАВДАННЯ BPMN</small>
          <b>{task.node?.name}</b>
          <span>{task.node?.block_type === "user_task" ? "User Task" : "Manual Task"}</span>
          <button onClick={() => mutate(() => api.completeWorkflowTask(run.id, task.id, { completed_by: "operator" }))}>
            Позначити виконаним
          </button>
        </article>
      ))}
    </div>
  );
}
function WorkOrders({ rows }: { rows: Row[] }) {
  return (
    <div className="side-list">
      <PaneTitle small="WORK ORDERS" title={`${rows.length} заявок`} />
      {rows.map((x) => (
        <article key={x.id}>
          <b>{x.result?.logical_id || x.node_id}</b>
          <span>
            {x.status} · ремонт {x.repair_hours || 0} год
          </span>
          <em>{x.completed_at ? "закрито" : "активна"}</em>
        </article>
      ))}
    </div>
  );
}
function Resources({
  state,
  transactions,
}: {
  state: any;
  transactions: Row[];
}) {
  return (
    <div className="side-list">
      <PaneTitle small="RESOURCE LEDGER" title="Ресурси" />
      {Object.entries(state || {}).map(([id, x]: any) => (
        <article key={id}>
          <b>{id}</b>
          <span>
            доступно {x.available} · резерв {x.reserved} {x.unit}
          </span>
        </article>
      ))}
      {transactions?.map((x) => (
        <article key={x.id}>
          <time>{clock(x.model_time)}</time>
          <b>
            {x.operation} · {x.resource_id}
          </b>
          <span>
            {x.quantity} {x.unit}
          </span>
        </article>
      ))}
    </div>
  );
}
function Commands({
  workflow,
  run,
}: {
  workflow: Row | null;
  run: Row | null;
}) {
  const [message, setMessage] = useState("");
  const commands = workflow?.version?.settings?.commands || [];
  return (
    <div className="side-list">
      <PaneTitle small="SCRIPT COMMANDS" title="Керування" />
      {commands.map((c: Row) => (
        <article key={c.id}>
          <b>{c.label}</b>
          <span>{Object.keys(c.parameters || {}).join(", ")}</span>
          <button
            disabled={!run}
            onClick={async () => {
              if (!run) return;
              const result = await api.userCommand(run.id, {
                command_type: c.id,
                payload: { quantity: 2 },
              });
              setMessage(`${c.label}: ${result.status}`);
            }}
          >
            Виконати
          </button>
        </article>
      ))}
      <p>{message || "Команди оголошуються workflow-скриптом."}</p>
    </div>
  );
}

const seriesColors = ["#f0bd63", "#b7f34a", "#64d8cb", "#d899ff", "#ff8f72"];

function PaneTitle({ small, title }: { small: string; title: string }) {
  return (
    <div className="pane-title">
      <small>{small}</small>
      <b>{title}</b>
    </div>
  );
}
function WorkflowElementForm({ node, save, readOnly }: { node: Row; save: (value: Row) => void; readOnly: boolean }) {
  const [name, setName] = useState(node.name || ""),
    [blockType, setBlockType] = useState(node.block_type || "component_command"),
    [eventType, setEventType] = useState(node.config?.event_type || "");
  useEffect(() => {
    setName(node.name || "");
    setBlockType(node.block_type || "component_command");
    setEventType(node.config?.event_type || "");
  }, [node.id, node.name, node.block_type, node.config?.event_type]);
  const kinds = [
    ["start", "Початкова подія"], ["event_trigger", "Проміжна подія"], ["timer", "Таймер"],
    ["condition", "Виключний шлюз"], ["parallel_split", "Паралельний шлюз"], ["join", "Об’єднання"],
    ["component_command", "Сервісна задача"], ["manual_command", "Ручна задача"], ["python_action", "Скриптова задача"],
    ["metric_check", "Бізнес-правило"], ["resource_operation", "Операція з ресурсом"], ["wait", "Очікування"],
    ["success", "Кінцева подія"], ["failure", "Кінцева подія з помилкою"],
  ];
  return <div className="workflow-element-form">
    <small>BPMN 2.0 · ВЛАСТИВОСТІ ЕЛЕМЕНТА</small>
    <label><span>Назва</span><input readOnly={readOnly} value={name} onChange={(event) => setName(event.target.value)} /></label>
    <label><span>Тип BPMN</span><select disabled={readOnly || node.block_type === "start"} value={blockType} onChange={(event) => setBlockType(event.target.value)}>{kinds.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    <label><span>Подія / дія</span><input readOnly={readOnly} value={eventType} onChange={(event) => setEventType(event.target.value)} placeholder="event.type" /></label>
    {!readOnly && <button onClick={() => save({ name, block_type: blockType, config: { ...(node.config || {}), event_type: eventType } })}>Зберегти властивості</button>}
    <details><summary>Розширені параметри</summary><JsonEditor readOnly={readOnly} label="JSON" value={node.config || {}} save={(config) => save({ config })} /></details>
  </div>;
}
function JsonEditor({
  label,
  value,
  save,
  readOnly = false,
}: {
  label: string;
  value: any;
  save: (v: any) => void;
  readOnly?: boolean;
}) {
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  useEffect(() => setText(JSON.stringify(value, null, 2)), [value]);
  return (
    <label className="editor">
      <span>{label}</span>
      <textarea
        readOnly={readOnly}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {!readOnly && (
        <button
          onClick={() => {
            try {
              save(JSON.parse(text));
            } catch {
              alert("Некоректний JSON");
            }
          }}
        >
          Зберегти
        </button>
      )}
    </label>
  );
}
function ParameterForm({ schema, value, save, readOnly }: { schema: Row; value: Row; save: (value: Row) => void; readOnly: boolean }) {
  const [draft, setDraft] = useState<Row>(value);
  useEffect(() => setDraft(value), [value]);
  const fields = [...new Set([...Object.keys(schema || {}), ...Object.keys(value || {})])];
  return <div className="parameter-form"><small>СТРУКТУРОВАНІ ПАРАМЕТРИ</small>{fields.map((key) => {
    const current = draft[key] ?? schema[key], type = typeof current;
    if (type === "boolean") return <label key={key}><span>{key.replaceAll("_", " ")}</span><input type="checkbox" checked={Boolean(current)} disabled={readOnly} onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })} /></label>;
    if (type === "number") return <label key={key}><span>{key.replaceAll("_", " ")}</span><input type="number" value={current ?? ""} disabled={readOnly} onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })} /></label>;
    if (type === "string") return <label key={key}><span>{key.replaceAll("_", " ")}</span><input value={current ?? ""} disabled={readOnly} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} /></label>;
    return null;
  })}{!readOnly && <button onClick={() => save(draft)}>Зберегти параметри</button>}<details><summary>Розширений JSON</summary><pre>{JSON.stringify(draft, null, 2)}</pre></details></div>;
}
function CodeEditor({
  value,
  save,
  readOnly = false,
}: {
  value: string;
  save: (v: string) => void;
  readOnly?: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="editor code">
      <span>Локальна поведінка Python · advanced</span>
      <textarea
        readOnly={readOnly}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {!readOnly && <button onClick={() => save(text)}>Зберегти Python</button>}
    </label>
  );
}
