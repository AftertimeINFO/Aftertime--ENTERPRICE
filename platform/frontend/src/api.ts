const API = import.meta.env.VITE_API_URL || "/api/v1";
export type Row = Record<string, any>;
export type PortContract = { key: string; name: string; direction: "input" | "output" | "bidirectional"; domain: string; role: string; quantity: string; unit: string; required: boolean; multiple: boolean; variables: Row[]; capabilities: string[] };
export type Observable = { address: string; scope: "component" | "port" | "connection" | "system"; target_id: string; target_key: string; target_name: string; metric_key: string; name: string; unit: string; value_type: string; path: string; recording: string; aggregation: string };
import type { EventAction, EventProgram } from "./eventDesigner";
export type Workspace = { project: Row; projects: Row[]; version: Row; models: Row[]; components: (Row & { ports: PortContract[] })[]; nodes: Row[]; edges: Row[]; scenarios: Row[]; resources: Row[]; runs: Row[]; scripts: Row[]; workflows: Row[]; metrics: Row[]; dashboards: Row[]; monitors: Row[]; event_types: Row[]; event_programs: EventProgram[]; observables: Observable[] };
// 1.28.0: while Aftertime is updated (API restarted) the proxy answers 502/503/504 or the connection fails. Reading
// requests wait for it quietly (up to UPDATE_WAIT_MS); a change is not repeated (it may have reached the API) and says so.
const RESTARTING = new Set([502, 503, 504]);
const UPDATE_WAIT_MS = 90_000;
const UPDATING = "Aftertime оновлюється або перезапускається (API тимчасово недоступний).";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function request<T>(path: string, init?: RequestInit, timeoutMs = 20_000): Promise<T> {
  const method = String(init?.method || "GET").toUpperCase();
  const reading = method === "GET" || method === "HEAD";
  const deadline = Date.now() + UPDATE_WAIT_MS;
  for (let pause = 1000; ; pause = Math.min(pause * 2, 8000)) {
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, { ...init, signal: init?.signal || timeout, headers: { "Content-Type": "application/json", ...init?.headers } });
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") throw new Error("Сервер не відповів за 20 секунд. Перевірте стан API/worker.");
      if (error instanceof TypeError && !init?.signal?.aborted) {  // the connection failed: the API is not up yet
        if (reading && Date.now() + pause < deadline) { await sleep(pause); continue; }
        throw new Error(`${UPDATING} ${reading ? "Оновіть сторінку за хвилину." : "Дію не виконано - повторіть за хвилину."}`);
      }
      throw error;
    }
    if (RESTARTING.has(response.status)) {
      if (reading && Date.now() + pause < deadline) { await sleep(pause); continue; }
      const body = await response.text();
      if (!body.trim().startsWith("{")) throw new Error(`${UPDATING} ${reading ? "Оновіть сторінку за хвилину." : "Дію, можливо, не виконано - перевірте й повторіть за хвилину."} (${response.status})`);
      return finish<T>(response, body);
    }
    return finish<T>(response);
  }
}

async function finish<T>(response: Response, known?: string): Promise<T> {
  // 1.62.0: the session ended (AUTH_MODE=required) - back to the sign-in, then to this page
  if (response.status === 401 && response.headers.get("X-Aftertime-Login") === "required") {
    const next = window.location.pathname + window.location.search + window.location.hash;
    window.location.href = `/api/v1/auth/login?${new URLSearchParams({ next })}`;
    throw new Error("Сеанс входу закінчився: перехід на сторінку входу…");
  }
  if (!response.ok) {
    const text = known ?? await response.text();
    if (/^\s*<(!doctype|html)/i.test(text)) throw new Error(`Помилка сервера ${response.status} ${response.statusText || ""}`.trim());
    let payload: any;
    try { payload = JSON.parse(text); } catch { payload = null; }
    const detail = payload?.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (detail?.errors) throw new Error(detail.errors.join(". "));
    if (detail?.message) throw new Error(detail.message);
    throw new Error(text || `${response.status}`);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
export const api = {
  workspace: (project?: string) => request<Workspace>(`/lab/workspace${project ? `?project_id=${encodeURIComponent(project)}` : ""}`),
  createProject: (body: Row) => request<Row>("/lab/projects", json("POST", body)),
  updateDashboard: (id: string, body: Row) => request<Row>(`/lab/dashboards/${id}`, json("PATCH", body)),
  graph: (version: string) => request<Row>(`/lab/versions/${version}/graph`),
  workflow: (version: string) => request<Row>(`/lab/workflows/${version}`),
  saveWorkflowBpmn: (version: string, bpmn_xml: string, bpmn_svg?: string) => request<Row>(`/lab/workflows/${version}/bpmn`, json("PUT", { bpmn_xml, ...(bpmn_svg ? { bpmn_svg } : {}) })),
  saveWorkflowSvg: (version: string, bpmn_svg: string, bpmn_sha256: string) => request<Row>(`/lab/workflows/${version}/svg`, json("PUT", { bpmn_svg, bpmn_sha256 })),
  workflowSvgUrl: (version: string) => `${API}/lab/workflows/${version}/svg`,
  testBindings: () => request<Row[]>("/lab/test-bindings"),
  e2eRuns: (version: string) => request<Row[]>(`/lab/workflows/${version}/e2e-runs`),
  standPreparation: () => request<Row>("/lab/stand/preparation"),
  standFile: (path: string) => request<Row>(`/lab/stand/files?path=${encodeURIComponent(path)}`),
  saveStandFile: (body: { path: string; text: string; sha: string; note?: string }) => request<Row>("/lab/stand/files", json("PUT", body)),
  standFileVersions: (path: string) => request<Row[]>(`/lab/stand/files/versions?path=${encodeURIComponent(path)}`),
  standFileVersion: (id: string) => request<Row>(`/lab/stand/files/versions/${id}`),
  startE2eRun: (version: string, binding?: string) => request<Row>(`/lab/workflows/${version}/e2e-runs${binding ? `?binding=${encodeURIComponent(binding)}` : ""}`, json("POST")),
  e2eRun: (id: string, start = 0) => request<Row>(`/lab/e2e-runs/${id}?start=${start}`),
  e2eFrames: (id: string, stream?: string) => request<Row[]>(`/lab/e2e-runs/${id}/frames${stream ? `?stream=${encodeURIComponent(stream)}` : ""}`),
  e2eRecordingUrl: (runId: string, stream = "screen") =>
    `${API}/lab/e2e-runs/${encodeURIComponent(runId)}/recording.mp4${stream === "screen" ? "" : `?stream=${encodeURIComponent(stream)}`}`,
  workflowReportResults: (versionId: string, limit = 10) => request<Row[]>(`/lab/workflows/${versionId}/report-results?limit=${limit}`),
  e2eFrameUrl: (id: string) => `${API}/lab/e2e-frames/${encodeURIComponent(id)}`,
  stopE2eRun: (id: string) => request<Row>(`/lab/e2e-runs/${id}/stop`, json("POST")),
  // env_ai_dev#41: stop what the stand runs now, wherever it was started (Aftertime, the center's launcher, CI)
  stopCenterJob: (job?: string) => request<Row>("/lab/center/stop", json("POST", job ? { job } : {})),
  // env_ai_dev#35: the test going on finishes, the next one waits until the run is resumed
  pauseE2eRun: (id: string) => request<Row>(`/lab/e2e-runs/${id}/pause`, json("POST")),
  resumeE2eRun: (id: string) => request<Row>(`/lab/e2e-runs/${id}/resume`, json("POST")),
  reportLaunches: () => request<Row[]>("/lab/reports/launches"),
  reportOverview: (launchId?: string, includeArchived = false) => request<Row>(`/lab/reports/overview?${new URLSearchParams({ ...(launchId ? { launch_id: launchId } : {}), ...(includeArchived ? { include_archived: "true" } : {}) })}`),
  reportResults: (filters: Row) => request<Row[]>(`/lab/reports/results?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][])}`),
  reportResult: (id: string) => request<Row>(`/lab/reports/results/${encodeURIComponent(id)}`),
  archiveTest: (history_id: string, name: string) => request<Row>("/lab/reports/archive", json("POST", { history_id, name })),
  restoreTest: (historyId: string) => request<Row>(`/lab/reports/archive/${encodeURIComponent(historyId)}`, json("DELETE")),
  packs: () => request<Row[]>("/lab/packs"),
  settings: () => request<Row>("/lab/settings"),
  installPack: (id: string) => request<Row>(`/lab/packs/${encodeURIComponent(id)}/install`, json("POST")),
  tests: (includeRetired = false) => request<Row[]>(`/lab/tests${includeRetired ? "?include_retired=true" : ""}`),
  test: (id: string) => request<Row>(`/lab/tests/${encodeURIComponent(id)}`),
  // env_ai_dev#32: delete a test from the suite (soft: history kept, restorable)
  deleteLabTest: (id: string, reason: string) => request<Row>(`/lab/tests/${encodeURIComponent(id)}`, json("DELETE", { reason })),
  restoreLabTest: (id: string) => request<Row>(`/lab/tests/${encodeURIComponent(id)}/restore`, json("POST")),
  // env_ai_dev#36: tree of test groups, tests made by hand
  testGroups: () => request<Row[]>("/lab/test-groups"),
  createTestGroup: (title: string, parent_id: string | null) => request<Row>("/lab/test-groups", json("POST", { title, parent_id })),
  updateTestGroup: (id: string, body: Row) => request<Row>(`/lab/test-groups/${encodeURIComponent(id)}`, json("PATCH", body)),
  deleteTestGroup: (id: string) => request<Row>(`/lab/test-groups/${encodeURIComponent(id)}`, json("DELETE")),
  moveInTestTree: (items: { kind: string; id: string }[], parent_id: string | null, before: { kind: string; id: string } | null = null) =>
    request<Row>("/lab/test-tree/move", json("POST", { items, parent_id, before })),
  createLabTest: (body: { title: string; id?: string; group_id: string | null; description?: string }) => request<Row>("/lab/tests", json("POST", body)),
  updateLabTest: (id: string, body: Row) => request<Row>(`/lab/tests/${encodeURIComponent(id)}`, json("PATCH", body)),
  // env_ai_dev#28: the Vanessa scenario of a test, kept and versioned in Aftertime
  // env_ai_dev#34: executed steps of a test run (events of the agent), one entry per scenario line run
  agents: () => request<Row[]>("/lab/agents"),
  createAgent: (name: string) => request<Row>("/lab/agents", { method: "POST", body: JSON.stringify({ name }) }),
  revokeAgent: (id: string) => request<Row>(`/lab/agents/${encodeURIComponent(id)}`, { method: "DELETE" }),
  runSteps: (id: string) => request<Row>(`/lab/e2e-runs/${encodeURIComponent(id)}/steps`),
  // Aftertime 1.15.0 (B24 26027): time of every scenario line over the latest runs of one scenario version
  stepDurations: (testId: string, version?: number) =>
    request<Row>(`/lab/tests/${encodeURIComponent(testId)}/step-durations${version ? `?version=${version}` : ""}`),
  testScenario: (id: string) => request<Row>(`/lab/tests/${encodeURIComponent(id)}/scenario`),
  saveTestScenario: (id: string, body: Row) => request<Row>(`/lab/tests/${encodeURIComponent(id)}/scenario`, json("PUT", body)),
  importTestScenario: (id: string) => request<Row>(`/lab/tests/${encodeURIComponent(id)}/scenario/import-stand`, json("POST")),
  resultsSummary: () => request<Row>("/lab/results/summary"),
  // env_ai_dev#29: last tested configuration version and how the suite ended on it
  resultsVersion: (level = 4) => request<Row>(`/lab/results/version?level=${level}`),
  resultsMatrix: (suite = "") => request<Row>(`/lab/results/matrix${suite ? `?suite=${encodeURIComponent(suite)}` : ""}`),
  centerState: () => request<Row>("/lab/center/state"),
  centerRuns: () => request<Row[]>("/lab/center/runs"),
  startCenterRun: (body: Row) => request<Row>("/lab/center/runs", json("POST", body)),
  // Aftertime 1.7.0: files of the machine under test, read by its agent (the API cannot reach the VM)
  requestVmFile: (kind: "list" | "read", path: string) => request<Row>("/lab/vm-files", json("POST", { kind, path })),
  vmFile: (id: string) => request<Row>(`/lab/vm-files/${id}`),
  reportAttachmentUrl: (source: string) => `${API}/lab/reports/attachments/${encodeURIComponent(source)}`,
  createWorkflow: (body: Row) => request<Row>("/lab/workflows", json("POST", body)),
  updateWorkflow: (version: string, body: Row) => request<Row>(`/lab/workflows/${version}`, json("PATCH", body)),
  addWorkflowNode: (version: string, body: Row) => request<Row>(`/lab/workflows/${version}/nodes`, json("POST", body)),
  updateWorkflowNode: (id: string, body: Row) => request<Row>(`/lab/workflows/nodes/${id}`, json("PATCH", body)),
  deleteWorkflowNode: (id: string) => request<void>(`/lab/workflows/nodes/${id}`, json("DELETE")),
  addWorkflowTransition: (version: string, body: Row) => request<Row>(`/lab/workflows/${version}/transitions`, json("POST", body)),
  deleteWorkflowTransition: (id: string) => request<void>(`/lab/workflows/transitions/${id}`, json("DELETE")),
  cloneWorkflow: (version: string) => request<Row>(`/lab/workflows/${version}/clone`, json("POST")),
  validateWorkflow: (version: string) => request<Row>(`/lab/workflows/${version}/validate`, json("POST")),
  publishWorkflow: (version: string) => request<Row>(`/lab/workflows/${version}/publish`, json("POST")),
  scenarioTimeline: (id: string) => request<Row>(`/lab/scenarios/${id}/timeline`),
  scenarioAssembly: (id: string) => request<Row>(`/lab/scenarios/${id}/assembly`),
  cloneAssembly: (id: string) => request<Row>(`/lab/assemblies/${id}/clone`, json("POST")),
  processSet: (version: string) => request<Row>(`/lab/process-sets/${version}`),
  cloneProcessSet: (version: string) => request<Row>(`/lab/process-set-versions/${version}/clone`, json("POST")),
  addNode: (version: string, body: Row) => request<Row>(`/lab/versions/${version}/nodes`, json("POST", body)),
  updateNode: (id: string, body: Row) => request<Row>(`/lab/nodes/${id}`, json("PATCH", body)),
  deleteNode: (id: string) => request<void>(`/lab/nodes/${id}`, json("DELETE")),
  addEdge: (version: string, body: Row) => request<Row>(`/lab/versions/${version}/edges`, json("POST", body)),
  updateEdge: (id: string, body: Row) => request<Row>(`/lab/edges/${id}`, json("PATCH", body)),
  deleteEdge: (id: string) => request<void>(`/lab/edges/${id}`, json("DELETE")),
  observables: (version: string, target?: string) => request<{ items: Observable[] }>(`/lab/versions/${version}/observables${target ? `?target_id=${encodeURIComponent(target)}` : ""}`),
  createMonitor: (version: string, body: Row) => request<Row>(`/lab/versions/${version}/monitors`, json("POST", body)),
  updateMonitor: (id: string, body: Row) => request<Row>(`/lab/monitors/${id}`, json("PATCH", body)),
  eventPrograms: (version: string) => request<{ items: EventProgram[] }>(`/lab/versions/${version}/event-programs`),
  qualificationDefinition: (version: string) => request<{ item: Row | null }>(`/lab/versions/${version}/qualification-definition`),
  saveQualificationDefinition: (version: string, document: Row) => request<Row>(`/lab/versions/${version}/qualification-definition`, json("PUT", { document })),
  replayQualificationDefinition: (version: string) => request<Row>(`/lab/versions/${version}/qualification-definition/replay`, json("POST"), 60_000),
  createEventProgram: (version: string, body: Row) => request<EventProgram>(`/lab/versions/${version}/event-programs`, json("POST", body)),
  updateEventProgram: (id: string, body: Row) => request<EventProgram>(`/lab/event-programs/${id}`, json("PATCH", body)),
  deleteEventProgram: (id: string) => request<void>(`/lab/event-programs/${id}`, json("DELETE")),
  createEventAction: (program: string, body: Row) => request<EventAction>(`/lab/event-programs/${program}/actions`, json("POST", body)),
  updateEventAction: (id: string, body: Row) => request<EventAction>(`/lab/event-actions/${id}`, json("PATCH", body)),
  deleteEventAction: (id: string) => request<void>(`/lab/event-actions/${id}`, json("DELETE")),
  createScenarioEvent: (scenario: string, body: Row) => request<Row>(`/lab/scenarios/${scenario}/events`, json("POST", body)),
  updateScenarioEvent: (id: string, body: Row) => request<Row>(`/lab/scenario-events/${id}`, json("PATCH", body)),
  deleteScenarioEvent: (id: string) => request<void>(`/lab/scenario-events/${id}`, json("DELETE")),
  pilotQualification: () => request<Row>("/lab/qualification/pilots", undefined, 60_000),
  createCepRule: (scenario: string, body: Row) => request<Row>(`/lab/scenarios/${scenario}/cep-rules`, json("POST", body)),
  validate: (version: string) => request<Row>(`/lab/versions/${version}/validate`, json("POST")),
  publish: (version: string) => request<Row>(`/lab/versions/${version}/publish`, json("POST")),
  clone: (version: string) => request<Row>(`/lab/versions/${version}/clone`, json("POST")),
  testComponent: (id: string, body: Row) => request<Row>(`/lab/components/${id}/test`, json("POST", body)),
  startRun: (body: Row) => request<Row>("/lab/runs", json("POST", body)),
  getRun: (id: string) => request<Row>(`/lab/runs/${id}`),
  seek: (id: string, body: Row) => request<Row>(`/lab/runs/${id}/seek`, json("POST", body)),
  command: (id: string, body: Row) => request<Row>(`/lab/runs/${id}/commands`, json("POST", body)),
  inject: (id: string, body: Row) => request<Row>(`/lab/runs/${id}/events`, json("POST", body)),
  samples: (id: string) => request<Row>(`/lab/runs/${id}/samples`),
  workflows: (id: string) => request<Row>(`/lab/runs/${id}/workflows`),
  completeWorkflowTask: (run: string, token: string, body: Row = {}) => request<Row>(`/lab/runs/${run}/workflow-tasks/${token}/complete`, json("POST", body)),
  userCommand: (id: string, body: Row) => request<Row>(`/lab/runs/${id}/user-commands`, json("POST", body)),
  testScript: (id: string, body: Row) => request<Row>(`/lab/scripts/versions/${id}/test`, json("POST", body)),
  // Contours (C4 model, entry points http/https) and API tests from templates, without video
  environments: () => request<Row[]>("/lab/environments"),
  environment: (id: string) => request<Row>(`/lab/environments/${encodeURIComponent(id)}`),
  createEnvironment: (body: Row) => request<Row>("/lab/environments", json("POST", body)),
  saveEnvironment: (id: string, body: Row) => request<Row>(`/lab/environments/${encodeURIComponent(id)}`, json("PUT", body)),
  // 1.55.0: modules of the core (switched on per contour in model.modules)
  modules: () => request<Row[]>("/lab/modules"),
  // 1.54.0: the halls of a LANState map as nodes; nothing is saved - the answer is the model for the draft
  importLanstate: (id: string, body: Row) => request<Row>(`/lab/environments/${encodeURIComponent(id)}/import-lanstate`, json("POST", body), 60_000),
  environmentVersions: (id: string) => request<Row[]>(`/lab/environments/${encodeURIComponent(id)}/versions`),
  environmentVersion: (id: string) => request<Row>(`/lab/environment-versions/${id}`),
  // CI/CD pipelines: .gitlab-ci.yml of the stand, local runs by the bridge, GitLab status and sync
  pipelineDefinition: () => request<Row>("/lab/pipelines/definition"),
  pipelinePlan: (event: string, variables: Row = {}) => request<Row>("/lab/pipelines/plan", json("POST", { event, variables })),
  startPipelineRun: (body: Row) => request<Row>("/lab/pipelines/runs", json("POST", body)),
  pipelineRuns: (source?: string) => request<Row[]>(`/lab/pipelines/runs${source ? `?source=${source}` : ""}`),
  pipelineRun: (id: string) => request<Row>(`/lab/pipelines/runs/${id}`),
  cancelPipelineRun: (id: string) => request<Row>(`/lab/pipelines/runs/${id}/cancel`, json("POST")),
  pushPipelineRun: (id: string, sha: string) => request<Row>(`/lab/pipelines/runs/${id}/push`, json("POST", { sha }), 120_000),
  pipelineJob: (id: string) => request<Row>(`/lab/pipelines/jobs/${id}`),
  playPipelineJob: (id: string) => request<Row>(`/lab/pipelines/jobs/${id}/play`, json("POST")),
  cancelPipelineJob: (id: string) => request<Row>(`/lab/pipelines/jobs/${id}/cancel`, json("POST")),
  gitlabStatus: () => request<Row>("/lab/gitlab/status"),
  gitlabCheck: () => request<Row>("/lab/gitlab/check", json("POST"), 30_000),
  gitlabSync: () => request<Row>("/lab/gitlab/sync", json("POST"), 120_000),
  environmentDslUrl: (id: string) => `${API}/lab/environments/${encodeURIComponent(id)}/c4.dsl`,
  importConfig: (force = false) => request<Row>("/lab/environments/import-config", json("POST", { force })),
  secrets: () => request<Row[]>("/lab/secrets"),
  // 1.84.0: the types of systems and their parameters («Контури → Типи систем»)
  systemTypes: () => request<Row>("/lab/c4/system-types"),
  saveSystemTypes: (body: Row) => request<Row>("/lab/c4/system-types", json("PUT", body)),
  saveSecret: (name: string, value: string, description?: string) => request<Row>(`/lab/secrets/${encodeURIComponent(name)}`, json("PUT", { value, description })),
  deleteSecret: (name: string) => request<Row>(`/lab/secrets/${encodeURIComponent(name)}`, json("DELETE")),
  // 1.106.0: the area of a secret (contour:<id> | system | "" - automatic) and its protection; an administrator of the stand
  secretPolicy: (name: string, body: { area?: string; protected?: boolean }) =>
    request<Row>(`/lab/secrets/${encodeURIComponent(name)}/policy`, json("PUT", body)),
  secretStore: () => request<Row>("/lab/secret-store"),   // 1.67.0: provider of the values and its state
  apiTemplates: () => request<Row[]>("/lab/api-templates"),
  apiTemplate: (id: string) => request<Row>(`/lab/api-templates/${encodeURIComponent(id)}`),
  validateApiTemplate: (source: string) => request<Row>("/lab/api-templates/validate", json("POST", { source })),
  createApiTemplate: (source: string, note = "") => request<Row>("/lab/api-templates", json("POST", { source, note })),
  saveApiTemplate: (id: string, source: string, revision: number, note = "") => request<Row>(`/lab/api-templates/${encodeURIComponent(id)}`, json("PUT", { source, revision, note })),
  archiveApiTemplate: (id: string) => request<Row>(`/lab/api-templates/${encodeURIComponent(id)}`, json("DELETE")),
  apiTemplateVersions: (id: string) => request<Row[]>(`/lab/api-templates/${encodeURIComponent(id)}/versions`),
  startApiRun: (body: Row) => request<Row>("/lab/api-runs", json("POST", body)),
  apiRuns: (environment?: string) => request<Row[]>(`/lab/api-runs${environment ? `?environment=${encodeURIComponent(environment)}` : ""}`),
  apiRun: (id: string) => request<Row>(`/lab/api-runs/${id}`),
  apiRunFileUrl: (id: string, kind: "ctrf.json" | "junit.xml") => `${API}/lab/api-runs/${id}/${kind}`,
};

const ENVIRONMENT_STORE = "aftertime.environment";
/** The contour picked in the top bar: API tests and the contour pages use it. */
export function storedEnvironment(): string {
  try { return window.localStorage.getItem(ENVIRONMENT_STORE) || ""; } catch { return ""; }
}
export function storeEnvironment(id: string) {
  try { window.localStorage.setItem(ENVIRONMENT_STORE, id); } catch { /* not kept: fine */ }
}
